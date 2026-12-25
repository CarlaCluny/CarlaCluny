// 网盘音乐：通过内网里的 OpenList 读取夸克网盘。只列目录和读文件，不上传、改名或删除。
import fs from 'node:fs';
import path from 'node:path';
import { SourceError } from './qq.js';

export const MOUNT = '/夸克网盘';
const AUDIO = { '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg' };
const ext = (p) => path.posix.extname(p).toLowerCase();
const join = (dir, name) => (dir === '/' ? '' : dir) + '/' + name;
const MAX_DIRS = 2000, MAX_SONGS = 20000, FRESH = 24 * 3600e3;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function cleanPath(v) {
  const p = String(v || '/');
  if (p.length > 1000 || !p.startsWith('/') || /[\0\\]/.test(p) || p.split('/').some((s) => s === '..' || s === '.')) throw new SourceError('文件位置不对');
  return p.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
}

export function createPan({ url, password, dataDir, request = fetch, gap = 150 }) {
  const base = url.replace(/\/$/, ''), indexFile = path.join(dataDir, 'pan-index.json');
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
    return request(base + u.pathname + u.search, { headers, signal });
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
      const r = await open(p, range ? { Range: range } : {}, signal);
      return { r, type: AUDIO[ext(p)] };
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
