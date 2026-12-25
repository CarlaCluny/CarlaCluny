import { logError } from './log.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const FONTS = path.dirname(createRequire(import.meta.url).resolve('@fontsource/noto-serif-sc/package.json'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json' };
const DAY = 86400e3;
const MID = /^\w{1,32}$/;

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

export function createApp({ qq, pan = null, password, dataDir }) {
  if (!password || password.length < 8) throw new Error('请设置 PLAYER_PASSWORD，至少 8 位');
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const secretFile = path.join(dataDir, 'secret');
  const loginFile = path.join(dataDir, 'qq-login.json');
  if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  // 密码参与签名：改密码后，旧的登录全部失效。
  const key = crypto.createHmac('sha256', fs.readFileSync(secretFile, 'utf8')).update(password).digest();
  const sign = (v) => crypto.createHmac('sha256', key).update(v).digest('base64url');
  const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());

  let cookie = '';
  try { cookie = JSON.parse(fs.readFileSync(loginFile, 'utf8')).cookie || ''; } catch { /* 还没登录 */ }
  const setCookie = (v) => {
    cookie = v;
    urls.clear();
    if (v) fs.writeFileSync(loginFile, JSON.stringify({ cookie: v }), { mode: 0o600 });
    else fs.rmSync(loginFile, { force: true });
  };

  const urls = new Map();      // mid -> { url, until }
  const all = { n: 0, until: 0 }; // 不分地址的总次数，防止伪造地址绕过
  const fails = new Map();     // ip -> { n, until }
  const logins = new Map();    // 二维码会话，密钥不发给网页

  const clientIp = (req) => {
    const from = req.socket.remoteAddress || '';
    const inner = /^(::1$|(::ffff:)?(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/.test(from);
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
    return inner && fwd ? fwd : from;
  };
  const authed = (req) => {
    const v = /(?:^|;\s*)corona=(\d+)\.([\w-]+)/.exec(req.headers.cookie || '');
    return !!v && +v[1] > Date.now() && same(v[2], sign(v[1]));
  };
  const json = (res, data, status = 200, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(data));
  };
  const body = async (req, max = 4096) => {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new HttpError(415, '格式不对');
    let s = '';
    for await (const c of req) { s += c; if (s.length > max) throw new HttpError(413, '内容太长'); }
    try { return JSON.parse(s) || {}; } catch { throw new HttpError(400, '格式不对'); }
  };
  const resolveUrl = async (mid, media, fresh, info) => {
    const hit = urls.get(mid);
    if (!fresh && hit && hit.until > Date.now()) return hit.url;
    const url = await qq.playUrl(mid, media, cookie, info);
    if (urls.size > 500) urls.clear();
    urls.set(mid, { url, until: Date.now() + 20 * 60e3 });
    return url;
  };

  async function login(req, res) {
    const ip = clientIp(req), f = fails.get(ip);
    if (all.until < Date.now()) { all.n = 0; all.until = Date.now() + 10 * 60e3; }
    if (all.n >= 100 || (f && f.n >= 8 && f.until > Date.now())) throw new HttpError(429, '试错太多次，请 10 分钟后再试');
    const { password: given } = await body(req);
    if (typeof given !== 'string' || !same(given, password)) {
      all.n++;
      if (fails.size > 5000) fails.clear();
      fails.set(ip, { n: f && f.until > Date.now() ? f.n + 1 : 1, until: Date.now() + 10 * 60e3 });
      throw new HttpError(401, '密码不对');
    }
    fails.delete(ip);
    const until = String(Date.now() + 90 * DAY);
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    json(res, { ok: true }, 200, { 'Set-Cookie': `corona=${until}.${sign(until)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${90 * 86400}${secure}` });
  }

  async function stream(req, res, mid, media, info) {
    const gone = new AbortController();
    res.on('close', () => gone.abort());
    const open = async (fresh) => {
      const url = await resolveUrl(mid, media, fresh, info);
      const headers = { 'User-Agent': 'Mozilla/5.0' };
      if (/\.qq\.com$/.test(new URL(url).hostname)) headers.Referer = 'https://y.qq.com/';
      if (req.headers.range) headers.Range = req.headers.range;
      return fetch(url, { headers, signal: gone.signal });
    };
    let r = await open(false);
    if (r.status === 403 || r.status === 404) { await r.body?.cancel(); r = await open(true); }
    if (!r.ok) { await r.body?.cancel(); throw new HttpError(502, '歌曲打不开，可能限制了服务器所在地区'); }
    const type = r.headers.get('content-type') || '';
    if (/^(text|application\/json)/i.test(type)) { await r.body?.cancel(); throw new HttpError(502, '拿到的不是歌曲文件，请稍后再试'); }
    const out = { 'Content-Type': /^audio\//i.test(type) ? type : 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store' };
    for (const h of ['content-length', 'content-range']) if (r.headers.get(h)) out[h] = r.headers.get(h);
    res.writeHead(r.status, out);
    await pipeline(Readable.fromWeb(r.body), res).catch(() => {});
  }

  async function panStream(req, res, p) {
    const gone = new AbortController();
    res.on('close', () => gone.abort());
    const f = await pan.stream(p, req.headers.range, gone.signal);
    if (f.status === 416) { res.writeHead(416, { 'Content-Range': `bytes */${f.total}` }); return res.end(); }
    const out = { 'Content-Type': f.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'Content-Length': f.to - f.from + 1 };
    if (f.status === 206) out['Content-Range'] = `bytes ${f.from}-${f.to}/${f.total}`;
    res.writeHead(f.status, out);
    if (req.method === 'HEAD') return res.end();
    await pipeline(Readable.from(f.body), res).catch((e) => { if (!gone.signal.aborted) logError('网盘歌曲中断', e?.message); });
  }
  async function panApi(req, res, act, q, post) {
    if (!pan) throw new HttpError(503, '夸克网盘要先在服务器的 .env 里填 OPENLIST_PASSWORD');
    const p = q.get('p') || '/';
    if (post && !/^application\/json/.test(req.headers['content-type'] || '')) throw new HttpError(415, '格式不对');
    if (post) switch (act) {
      case 'qr': return json(res, await pan.qr());
      case 'check': return json(res, await pan.check());
      case 'cookie': return json(res, await pan.cookie((await body(req, 20000)).cookie));
      case 'logout': await pan.logout(); return json(res, { ok: true });
      case 'rescan': pan.rescan(); return json(res, { ok: true });
    } else switch (act) {
      case 'state': return json(res, await pan.state());
      case 'list': return json(res, await pan.list(p));
      case 'search': return json(res, pan.search((q.get('q') || '').trim().slice(0, 80)));
      case 'stream': return panStream(req, res, p);
      case 'why': return json(res, await pan.why(p));
      case 'lyric': return json(res, { lrc: await pan.lyric(p) });
    }
    throw new HttpError(404, '没有这个功能');
  }

  async function pic(res, kind, mid, small) {
    for (const size of small ? [300] : [800, 500, 300]) {
      const src = await qq.picture(kind, mid, size);
      if (!src) break;
      const r = await fetch(src, { signal: AbortSignal.timeout(12000) }).catch(() => null);
      if (r?.ok && /^image\//.test(r.headers.get('content-type') || '')) {
        const data = Buffer.from(await r.arrayBuffer());
        res.writeHead(200, { 'Content-Type': r.headers.get('content-type'), 'Content-Length': data.length, 'Cache-Control': 'private, max-age=604800' });
        return res.end(data);
      }
      await r?.body?.cancel();
    }
    throw new HttpError(404, '没有图片');
  }

  async function api(req, res, url) {
    const p = url.pathname.slice(5), q = url.searchParams, post = req.method === 'POST';
    if (p === 'login' && post) return login(req, res);
    if (!authed(req)) throw new HttpError(401, '请先输入访问密码');
    const [name, a, b] = p.split('/');
    const mid = () => { if (!MID.test(a || '')) throw new HttpError(400, '歌曲编号不对'); return a; };
    if (name === 'pan' && ['GET', 'POST'].includes(req.method)) return panApi(req, res, a, q, post);
    if (post) {
      if (p === 'logout') return json(res, { ok: true }, 200, { 'Set-Cookie': 'corona=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' });
      if (p === 'qq/start') {
        const s = await qq.loginStart(), id = crypto.randomUUID();
        if (logins.size > 20) logins.clear();
        logins.set(id, s);
        return json(res, { id, img: s.img });
      }
      if (p === 'qq/check') {
        const { id } = await body(req), s = logins.get(id);
        if (!s) return json(res, { state: 'expired' });
        const r = await qq.loginCheck(s);
        if (r.state !== 'waiting') logins.delete(id);
        if (r.state === 'ok') setCookie(r.cookie);
        return json(res, { state: r.state });
      }
      if (p === 'qq/logout') { setCookie(''); return json(res, { ok: true }); }
      throw new HttpError(404, '没有这个功能');
    }
    if (req.method !== 'GET') throw new HttpError(405, '不支持');
    const media = MID.test(q.get('m') || '') ? q.get('m') : '';
    const info = { name: (q.get('n') || '').slice(0, 80), artist: (q.get('a') || '').slice(0, 80), dur: Number(q.get('d')) || 0 };
    switch (name) {
      case 'me': return json(res, { qq: !!cookie, pan: !!pan });
      case 'search': {
        const key = (q.get('q') || '').trim().slice(0, 80);
        if (q.get('from') === 'wy') {
          if (!qq.searchWy) throw new HttpError(503, '网易云要先在服务器的 .env 里填 CHKSZ_KEY，再重新启动播放器');
          return json(res, { songs: key ? await qq.searchWy(key) : [] });
        }
        return json(res, { songs: key ? await qq.search(key, 1) : [] });
      }
      case 'match': {   // 给本地歌曲找歌手海报和歌词
        const song = (q.get('name') || '').trim().slice(0, 80), artist = (q.get('artist') || '').trim().slice(0, 80);
        const where = (q.get('path') || '').slice(0, 1000).toLowerCase();
        if (!artist && song && where) {   // 网盘里的歌没写歌手：搜歌名，看哪位歌手出现在文件夹名里
          const plain = (x) => x.toLowerCase().replace(/[（(【\[].*$/, '').replace(/\s+/g, '');
          const find = (list) => list.filter((s) => plain(s.name) === plain(song)).map((s) => ({ s, who: s.artist.split(' / ').find((a) => a.length > 1 && where.includes(a.toLowerCase())) })).find((x) => x.who);
          const folder = where.split('/').slice(2, -1).join(' ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\b(wav|flac|mp3|cd\d*|\d+)\b/g, ' ').trim().slice(0, 40);
          const hit = find(await qq.search(song, 1)) || (folder ? find(await qq.search(song + ' ' + folder, 1)) : null);
          if (!hit) return json(res, { singerMid: '', albumMid: '', mid: '' });
          const lead = hit.s.artist.split(' / ')[0] === hit.who;
          return json(res, { artist: hit.s.artist, album: hit.s.album, singerMid: lead ? hit.s.singerMid : '', albumMid: hit.s.albumMid, mid: hit.s.mid });
        }
        if (!artist) return json(res, { singerMid: '', albumMid: '', mid: '' });
        const same = (x) => x.toLowerCase() === artist.toLowerCase();
        const by = (await qq.search((song + ' ' + artist).trim(), 1)).filter((s) => s.artist.split(' / ').some(same));
        const first = (list) => list.find((s) => same(s.artist.split(' / ')[0]));
        // 冷门歌搜不到时，只按歌手再找一次，至少海报能对上。
        const lead = first(by) || first(await qq.search(artist, 1));
        return json(res, { singerMid: lead?.singerMid || '', albumMid: lead?.albumMid || '', mid: by.find((s) => s.name.toLowerCase() === song.toLowerCase())?.mid || '' });
      }
      case 'stream': return stream(req, res, mid(), media, info);
      case 'why': await resolveUrl(mid(), media, true, info); return json(res, { ok: true });
      case 'lyric': return json(res, { lrc: await qq.lyric(mid(), cookie) });
      case 'pic':
        if (!['singer', 'album'].includes(a) || !MID.test(b || '')) throw new HttpError(400, '图片编号不对');
        return pic(res, a, b, q.has('s'));
      case 'playlists': return json(res, { lists: cookie ? await qq.playlists(cookie) : [] });
      case 'playlist':
        if (!/^\d{1,20}$/.test(a || '')) throw new HttpError(400, '歌单编号不对');
        return json(res, { songs: await qq.playlist(a, cookie) });
      default: throw new HttpError(404, '没有这个功能');
    }
  }

  function file(req, res, url) {
    let root = PUBLIC, rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const font = rel.startsWith('/fonts/');
    if (font) { root = FONTS; rel = rel.slice(6); if (!/^\/([\w-]+\.css|files\/[\w-]+\.woff2?)$/.test(rel)) throw new HttpError(404, '没有这个文件'); }
    const full = path.join(root, rel);
    if (rel.includes('\0') || !full.startsWith(path.resolve(root)) || !TYPES[path.extname(full)] || !fs.existsSync(full)) throw new HttpError(404, '没有这个文件');
    const st = fs.statSync(full), tag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const h = { 'Content-Type': TYPES[path.extname(full)], ETag: tag, 'Cache-Control': font ? 'public, max-age=31536000, immutable' : 'no-cache' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); }
    res.writeHead(200, { ...h, 'Content-Length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(full).pipe(res);
  }

  return http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (req.method === 'GET' || req.method === 'HEAD') file(req, res, url);
      else throw new HttpError(405, '不支持');
    } catch (e) {
      if (res.headersSent || res.destroyed) return res.destroy();
      const known = e instanceof HttpError || e?.constructor?.name === 'SourceError';
      if (!known) logError('请求出错', req.url.split('?')[0], e?.message);
      json(res, { error: known ? e.message : '服务器出错了' }, e.status || (known ? 502 : 500));
    }
  });
}
