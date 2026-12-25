// 网盘音乐：通过内网里的 OpenList 读取夸克网盘。只列目录和读文件，不上传、改名或删除。
import fs from 'node:fs';
import path from 'node:path';
import { SourceError } from './qq.js';
import { convert, plan, wavInfo } from './wav.js';

export const MOUNT = '/夸克网盘';
const AUDIO = { '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg' };
const ext = (p) => path.posix.extname(p).toLowerCase();
const join = (dir, name) => (dir === '/' ? '' : dir) + '/' + name;
const MAX_DIRS = 2000, MAX_SONGS = 20000, FRESH = 24 * 3600e3;
const SEG = 8 << 20;   // 每次向 OpenList 要 8MB。超过 10MB 时它会多路下载，且没取到就先回复成功，容易中途断掉
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// 看文件开头判断真实格式：扩展名和内容对不上的歌很常见，类型报错了 iPhone 会拒绝播放。
export function sniff(b, fallback) {
  const s = String.fromCharCode(...b.subarray(0, 16));
  if (s.startsWith('fLaC')) return { type: 'audio/flac', name: 'FLAC' };
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WAVE') {
    if (b.length < 36 || s.slice(12, 16) !== 'fmt ') return { type: 'audio/wav', name: 'WAV' };
    const v = new DataView(b.buffer, b.byteOffset, b.length), tag = v.getUint16(20, true);
    if (![1, 3, 0xfffe].includes(tag)) return { bad: '这个 WAV 用了特殊编码，浏览器放不了' };
    return { type: 'audio/wav', name: `WAV ${v.getUint16(34, true)}位 ${v.getUint32(24, true) / 1000}kHz`, need: Math.round(v.getUint32(28, true) / 1024) };
  }
  if (s.startsWith('OggS')) return { type: 'audio/ogg', name: 'OGG' };
  if (s.slice(4, 8) === 'ftyp') return { type: 'audio/mp4', name: 'M4A' };
  if (s.startsWith('ID3')) return fallback === 'audio/flac' ? { type: fallback, name: 'FLAC' } : { type: 'audio/mpeg', name: 'MP3' };
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return { type: 'audio/aac', name: 'AAC' };
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return { type: 'audio/mpeg', name: 'MP3' };
  if (s.startsWith('CTENFDAM')) return { bad: '这是网易云的加密文件（NCM），放不了' };
  if (s.startsWith('MAC ')) return { bad: '这是 APE 格式，浏览器放不了' };
  if (s.startsWith('DSD ') || s.startsWith('FRM8')) return { bad: '这是 DSD 格式，浏览器放不了' };
  if (/^\s*[<{]/.test(s)) return { bad: '夸克返回的不是歌曲，可能登录失效或限制了下载', retry: true };
  return { type: fallback, name: '未知格式' };
}

export function cleanPath(v) {
  const p = String(v || '/');
  if (p.length > 1000 || !p.startsWith('/') || /[\0\\]/.test(p) || p.split('/').some((s) => s === '..' || s === '.')) throw new SourceError('文件位置不对');
  return p.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
}

export function createPan({ url, password, dataDir, request = fetch, gap = 150 }) {
  const base = url.replace(/\/$/, ''), indexFile = path.join(dataDir, 'pan-index.json');
  const heads = new Map();   // 文件位置 -> { type, name, total, until }
  let token = '', tokenAt = 0, blocked = 0, job = null, stop = 0;
  let index = { at: 0, files: [] };
  try { index = JSON.parse(fs.readFileSync(indexFile, 'utf8')); } catch { /* 还没扫描过 */ }

  async function raw(method, p, body) {
    let r;
    try {
      r = await request(base + p, { method, signal: AbortSignal.timeout(30000), headers: { 'Content-Type': 'application/json', ...(token && { Authorization: token }) }, body: body && JSON.stringify(body) });
      return await r.json();
    } catch { throw new SourceError('连不上 OpenList，请确认它已经启动'); }
  }
  async function login() {
    // 密码不对时别反复试，否则 OpenList 会锁住登录。
    if (blocked > Date.now()) throw new SourceError('登录不了 OpenList，请检查 .env 里的 OPENLIST_PASSWORD，它要和第一次启动时一样');
    token = '';
    const r = await raw('POST', '/api/auth/login', { username: 'admin', password });
    if (r.code !== 200 || !r.data?.token) { blocked = Date.now() + 60e3; return login(); }
    token = r.data.token; tokenAt = Date.now();
  }
  async function call(method, p, body) {
    if (!token || Date.now() - tokenAt > 12 * 3600e3) await login();
    let r = await raw(method, p, body);
    if (r.code === 401) { await login(); r = await raw(method, p, body); }
    return r;
  }
  async function need(method, p, body, what) {
    const r = await call(method, p, body);
    if (r.code !== 200) {
      const m = String(r.message || '');
      if (/not found/i.test(m)) throw new SourceError('网盘里找不到这个文件，可能已经移动或删除');
      if (/not init|need verify|login|cookie|token|401/i.test(m)) throw new SourceError('夸克网盘的登录失效了，请到曲库重新连接');
      throw new SourceError(what);
    }
    return r.data;
  }

  const storages = async () => (await need('GET', '/api/admin/storage/list?page=1&per_page=200', undefined, '读不到 OpenList 的设置')).content || [];
  const mine = async () => (await storages()).find((s) => s.mount_path === MOUNT);
  const drop = async (s) => { if (s) await need('POST', '/api/admin/storage/delete?id=' + s.id, undefined, '清除旧的连接失败'); };
  const create = async (driver, addition) => {
    await drop(await mine());
    await call('POST', '/api/admin/storage/create', { mount_path: MOUNT, driver, order: 0, cache_expiration: 30, web_proxy: true, webdav_policy: 'native_proxy', addition: JSON.stringify({ root_folder_id: '0', order_direction: 'asc', ...addition }) });
    return mine();
  };
  const reset = () => { stop++; job = null; index = { at: 0, files: [] }; fs.rmSync(indexFile, { force: true }); };

  async function dir(p, refresh) {
    const d = await need('POST', '/api/fs/list', { path: p, password: '', page: 1, per_page: 0, refresh: !!refresh }, '打不开这个文件夹');
    const out = { dirs: [], songs: [] };
    for (const f of d.content || []) {
      if (f.is_dir) out.dirs.push(join(p, f.name));
      else if (AUDIO[ext(f.name)]) out.songs.push(join(p, f.name));
    }
    const by = new Intl.Collator('zh', { numeric: true }).compare;
    out.dirs.sort(by); out.songs.sort(by);
    return out;
  }
  // 慢慢扫一遍文件夹，记下歌曲位置供搜索。一次一个，避免夸克嫌请求太密。
  function scan() {
    if (job) return;
    const me = ++stop, files = [], todo = ['/'];
    job = { found: 0 };
    (async () => {
      let done = 0, bad = 0;
      while (todo.length && done < MAX_DIRS && files.length < MAX_SONGS) {
        const p = todo.shift();
        try { const d = await dir(p); if (me !== stop) return; files.push(...d.songs); if (p.split('/').length < 14) todo.push(...d.dirs); bad = 0; } catch { if (++bad > 4 || p === '/') break; }
        done++; job.found = files.length;
        await wait(gap);
        if (me !== stop) return;
      }
      // 中途失败太多时，保留上一次的结果。
      if (!bad || files.length >= index.files.length) index = { at: Date.now(), files: files.slice(0, MAX_SONGS) };
      else index.at = Date.now();
      fs.writeFileSync(indexFile, JSON.stringify(index), { mode: 0o600 });
    })().catch(() => {}).finally(() => { if (me === stop) job = null; });
  }

  async function open(p, headers = {}, signal) {
    const d = await need('POST', '/api/fs/get', { path: p, password: '' }, '打不开这个文件');
    if (d.is_dir || !d.raw_url) throw new SourceError('打不开这个文件');
    const u = new URL(d.raw_url, base);   // 只取路径，固定从内网的 OpenList 读
    if (!u.pathname.startsWith('/p/')) throw new SourceError('这个网盘在 OpenList 里要打开「Web 代理」才能播放');
    return request(base + u.pathname + u.search, { headers: { 'User-Agent': UA, ...headers }, signal });
  }
  // 取一段，确认真的拿到了内容才算成功。
  async function part(p, from, to, signal) {
    const r = await open(p, { Range: `bytes=${from}-${to}` }, signal);
    const total = Number(/^bytes \d+-\d+\/(\d+)$/.exec(r.headers.get('content-range') || '')?.[1]) || 0;
    if (r.status === 206 && total) return { r, total };
    await r.body?.cancel();
    throw new SourceError(r.status === 200 ? '网盘不支持分段读取，放不了' : `夸克拒绝了下载（状态 ${r.status}），可能是登录失效、会员限制或请求太频繁`);
  }
  async function head(p, signal) {
    const hit = heads.get(p);
    if (hit && hit.until > Date.now()) return hit;
    const { r, total } = await part(p, 0, 63, signal), b = new Uint8Array(await r.arrayBuffer());
    if (!b.length) throw new SourceError('夸克没有给出内容，请稍后再试');
    const k = sniff(b, AUDIO[ext(p)]);
    if (k.bad) throw new SourceError(k.bad);
    if (heads.size > 500) heads.clear();
    const h = { ...k, total, size: total, until: Date.now() + 3600e3 };
    if (k.type === 'audio/wav') {
      const read = async (from, len) => new Uint8Array(await (await part(p, from, Math.min(total, from + len) - 1, signal)).r.arrayBuffer());
      h.conv = plan(await wavInfo(read, total));
      if (h.conv) h.total = h.conv.total;
    }
    heads.set(p, h);
    return h;
  }
  // 一段接一段往外送；断了就从断点继续，连续 4 次没有进展才放弃。
  async function* pour(p, pos, end, first, signal) {
    let bad = 0, next = first;
    while (pos <= end) {
      const at = pos;
      try {
        const { r } = next || await part(p, pos, Math.min(end, pos + SEG - 1), signal);
        next = null;
        for await (const c of r.body) { yield c; pos += c.length; }
      } catch (e) { next = null; if (signal?.aborted) throw e; if (pos === at && bad >= 3) throw e; }
      if (pos > at) bad = 0;
      else { if (++bad > 3) throw new SourceError('夸克中断了下载'); await wait(300 * bad); }
    }
  }

  return {
    async state() {
      const list = await storages(), s = list.find((x) => x.mount_path === MOUNT);
      return { connected: list.some((x) => x.status === 'work' && !x.disabled), quark: !s ? 'none' : s.status === 'work' ? 'ok' : 'lost', count: index.files.length, scanning: job?.found ?? null };
    },
    async qr() {
      const s = await create('QuarkTV', { link_method: 'download' });
      const img = /data:image\/[a-z]+;base64,[A-Za-z0-9+/=\s]+/.exec(s?.status || '')?.[0].replace(/\s/g, '');
      if (!img) { await drop(s); throw new SourceError('拿不到夸克的二维码，请稍后再试'); }
      return { img };
    },
    // 扫码后重新初始化一次，成功就说明已经登录。
    async check() {
      const s = await mine();
      if (!s) return { state: 'expired' };
      if (s.status !== 'work') {
        const r = await call('POST', '/api/admin/storage/update', s);
        if (r.code !== 200) return { state: 'waiting' };
      }
      reset(); scan();
      return { state: 'ok' };
    },
    async cookie(v) {
      const c = String(v || '').replace(/^cookie:\s*/i, '').replace(/[\r\n]+/g, ' ').trim();
      if (!/\w+=.+/.test(c)) throw new SourceError('Cookie 格式不对，请完整复制');
      const s = await create('Quark', { cookie: c, order_by: 'none', use_transcoding_address: false, only_list_video_file: false });
      if (s?.status !== 'work') { await drop(s); throw new SourceError('夸克不认这个 Cookie，请重新登录网页版后再复制'); }
      reset(); scan();
      return { state: 'ok' };
    },
    async logout() { await drop(await mine()); reset(); },
    rescan() { scan(); },
    async list(p) { return dir(cleanPath(p)); },
    search(word) {
      if (!job && Date.now() - index.at > FRESH) scan();
      const keys = word.toLowerCase().split(/\s+/).filter(Boolean), hits = [];
      for (const f of index.files) { const l = f.toLowerCase(); if (keys.every((k) => l.includes(k))) hits.push(f); if (hits.length >= 200) break; }
      const last = (f) => { const l = path.posix.basename(f).toLowerCase(); return keys.every((k) => l.includes(k)) ? 0 : 1; };
      return { songs: hits.sort((a, b) => last(a) - last(b)).slice(0, 100), scanning: job?.found ?? null };
    },
    async stream(p, range, signal) {
      p = cleanPath(p);
      if (!AUDIO[ext(p)]) throw new SourceError('这个格式放不了');
      const h = await head(p, signal), m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
      let from = 0, to = h.total - 1;
      if (m && m[1]) { from = +m[1]; if (m[2]) to = Math.min(to, +m[2]); } else if (m && m[2]) from = Math.max(0, h.total - +m[2]);
      if (from > to) return { status: 416, total: h.total };
      if (h.conv) {
        // 先拿到第一块再回复，免得答应了又给不出来。
        const it = convert(h.conv, from, to, (a, b) => pour(p, a, b, null, signal)), one = await it.next();
        const body = (async function* () { try { if (!one.done) { yield one.value; yield* it; } } finally { await it.return?.(); } })();
        return { status: m ? 206 : 200, type: h.type, from, to, total: h.total, body };
      }
      const first = await part(p, from, Math.min(to, from + SEG - 1), signal);
      return { status: m ? 206 : 200, type: h.type, from, to, total: h.total, body: pour(p, from, to, first, signal) };
    },
    // 播放失败后查原因：真的读 1MB，看格式和速度。
    async why(p) {
      p = cleanPath(p);
      if (!AUDIO[ext(p)]) throw new SourceError('这个格式放不了');
      heads.delete(p);
      const h = await head(p, AbortSignal.timeout(20000)), t = Date.now(), want = Math.min(h.size, 1 << 20);
      let got = 0;
      try { const { r } = await part(p, 0, want - 1, AbortSignal.timeout(12000)); for await (const c of r.body) got += c.length; } catch (e) { if (!got) throw e instanceof SourceError ? e : new SourceError('夸克太久没有给出内容，请稍后再试'); }
      const speed = Math.round(got / 1024 / Math.max(0.05, (Date.now() - t) / 1000)), info = `${h.name}${h.conv ? `，已转成 16位 ${h.conv.outRate / 1000}kHz` : ''}，${(h.size / 1048576).toFixed(1)}MB，每秒 ${speed}KB`;
      if (h.need && speed < h.need && got === want) return { ok: true, note: `夸克下载太慢（${info}），这首要每秒 ${h.need}KB 才流畅`, speed, got };
      return { ok: true, note: got < want ? `夸克下载太慢或中途断开（${info}）` : `文件能读到，但浏览器没放出来（${info}）`, speed, got };
    },
    async lyric(p) {
      p = cleanPath(p);
      if (!AUDIO[ext(p)]) return '';
      try {
        const r = await open(p.slice(0, -ext(p).length) + '.lrc', {}, AbortSignal.timeout(15000));
        if (!r.ok || +r.headers.get('content-length') > 500e3) { await r.body?.cancel(); return ''; }
        const b = await r.arrayBuffer();
        try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('gbk').decode(b); }
      } catch { return ''; }
    },
  };
}
