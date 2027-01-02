/**
 * 播放转发：浏览器没法自己打开的视频，由服务器带着登录信息去取，边收边发给用户
 * ------------------------------------------------------------
 *   - 地址里是签过名的票，只发给能看的人，过几个小时失效，别人拿去当代理用不了
 *   - 占服务器带宽，所以同时转发的人数有上限，由后台设置
 *   - 连不上、断了都自动重试；整个的 mp4 由 pull.js 分块取
 */
const crypto = require('crypto');
const express = require('express');
const { pipeline } = require('stream');
const { quickRequest, sameSite } = require('./urlGuard');
const { get: secret } = require('./secrets');
const { BROWSER_UA } = require('./quark');
const pull = require('./pull');
const { findEpisode, findOpen, getAddress, idOf, readAccount, readCover } = require('./own');

const KEY = secret('STREAM_SECRET');
const TICKET_HOURS = 8;
const IDLE = 60 * 1000; // 这么久没收数据就不算在看
const PASS_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];

const sign = (text) => crypto.createHmac('sha256', KEY).update(text).digest('base64url').slice(0, 27);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const watching = new Map(); // 谁 -> 最后一次收数据的时间

/** 转发名额还有没有；已经在看的人换集、拖进度不受影响 */
function hasRoom(viewer, max) {
  for (const [who, at] of watching) if (Date.now() - at > IDLE) watching.delete(who);
  return watching.has(viewer) || watching.size < max;
}

/** 给能看的人发一张票，返回播放地址 */
function relayUrl(ep, viewer, type) {
  const body = Buffer.from(JSON.stringify({ e: ep.id, v: viewer, x: Date.now() + TICKET_HOURS * 3600 * 1000 })).toString('base64url');
  return `/api/own/stream/${body}.${sign(body)}/${type === 'm3u8' ? 'index.m3u8' : 'video.mp4'}`;
}

function readTicket(raw) {
  const [body, mark = ''] = String(raw).split('.');
  if (!same(mark, sign(body))) return null;
  const ticket = JSON.parse(Buffer.from(body, 'base64url').toString());
  return ticket.x > Date.now() ? ticket : null;
}

/** 清单里的每个地址都换成经过服务器的，并签名，防止被改成别的网址 */
function rewritePlaylist(text, base, ticket) {
  const through = (raw) => {
    const u = Buffer.from(new URL(raw, base).href).toString('base64url');
    return `part?u=${u}&s=${sign(ticket + u)}`;
  };
  return text
    .split('\n')
    .map((line) => (line.startsWith('#') ? line.replace(/URI="([^"]+)"/g, (m, url) => `URI="${through(url)}"`) : line.trim() ? through(line.trim()) : line))
    .join('\n');
}

/** 取视频或其中一段；清单里的分段在别的网站上时不带登录信息 */
function fetchVideo(url, address, range) {
  const headers = { ...(address.headers || { 'User-Agent': BROWSER_UA }), ...(range ? { Range: range } : {}) };
  if (!sameSite(url, address.url)) delete headers.Cookie;
  return quickRequest(url, { timeout: 8000, responseType: 'stream', headers, reuse: true });
}

/** 夸克时不时连不上，换条连接多半就好 */
async function fetchSurely(url, address, range) {
  for (let n = 1; ; n++) {
    try {
      return await fetchVideo(url, address, range);
    } catch (e) {
      if (e.response || n === 3) throw e;
    }
  }
}

/** 地址过期或被拒绝时换一个；别人已经换过的直接用 */
async function renew(ep, old) {
  const now = await getAddress(ep, { origin: old.origin });
  return now.url !== old.url ? now : getAddress(ep, { fresh: true, origin: old.origin });
}

/** 分块取一集时用的 */
function sourceOf(ep, address) {
  let now = address;
  return async (range) => {
    const used = now;
    try {
      return await fetchVideo(used.url, used, range);
    } catch (e) {
      if (e.response && e.response.status !== 416 && now === used) now = await renew(ep, used);
      throw e;
    }
  };
}

/** 换了清晰度就是另一个文件，不能混在一起 */
const fileId = (ep, address) => [ep.id, address.height, address.duration].join('|');

async function readText(stream) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > 5 * 1024 * 1024) throw new Error('播放清单太大');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const clock = (s) => `${Math.floor(Math.round(s) / 60)} 分 ${Math.round(s) % 60} 秒`;

/** 试播时看一下视频本身：什么格式、多长、转完没有，这些对不上时拖进度条会出错 */
async function describe(address) {
  const parts = [`${address.type}${address.height ? ` ${address.height}p` : ''}${address.codec ? ` ${address.codec}` : ''}`];
  if (address.duration) parts.push(`夸克说长 ${clock(address.duration)}`);
  if (address.finish !== undefined) parts.push(`finish=${address.finish}`);
  if (address.type === 'm3u8') {
    try {
      let text = await readText((await fetchSurely(address.url, address)).data);
      const [, child] = /#EXT-X-STREAM-INF[^\n]*\n\s*([^#\s]\S*)/.exec(text) || [];
      if (/#EXT-X-MEDIA:[^\n]*TYPE=AUDIO[^\n]*URI=/.test(text)) parts.push('声音和画面分开存');
      if (child) text = await readText((await fetchSurely(new URL(child, address.url).href, address)).data);
      const pieces = [...text.matchAll(/#EXTINF:([\d.]+)/g)].map((m) => Number(m[1]));
      parts.push(`${text.includes('#EXT-X-MAP') ? 'fmp4' : 'ts'} 分片 ${pieces.slice(0, 4).join('/')} 秒`);
      if (text.includes('#EXT-X-DISCONTINUITY')) parts.push('中间有断点');
      parts.push(`实际有 ${clock(pieces.reduce((sum, x) => sum + x, 0))}`, text.includes('#EXT-X-ENDLIST') ? '已转完' : '还没转完，拖到后面会不准');
    } catch (e) {
      parts.push('服务器没能打开视频看一眼');
    }
  }
  return `视频：${parts.join('，')}`;
}

/** 试播时看一下能不能让用户直接连夸克 */
async function describeOpen(ep, origin) {
  const kinds = await findOpen(ep, origin).catch(() => []);
  if (!kinds.length) return '';
  const all = [...new Set(kinds.map(({ name, status, open }) => `${name} ${open ? '能开' : status || '连不上'}`))].join('，');
  return kinds.some((k) => k.open) ? `直连：有不用登录就能开的，以后优先用（${all}）` : `直连：夸克要登录才给放，用户没法直接连（${all}）`;
}

/** 试播时量一下服务器从夸克取视频有多快，够不够流畅播放 */
async function describeSpeed(ep, address) {
  try {
    const { size, bytes, seconds, retries } = await pull.speed(fileId(ep, address), sourceOf(ep, address));
    const rate = bytes / 1024 / Math.max(seconds, 0.1);
    const need = address.duration ? size / 1024 / address.duration : 0;
    return [
      `转发：服务器从夸克取，每秒 ${Math.round(rate)} KB${retries ? `，断线重连 ${retries} 次` : ''}`,
      need && `流畅播放每秒要 ${Math.round(need)} KB（每人占带宽约 ${((need * 8) / 1000).toFixed(1)} Mbps）`,
      need && rate < need * 1.3 && '偏慢，会卡'
    ].filter(Boolean).join('，');
  } catch (e) {
    return `转发：服务器没能从夸克取到视频（${e.message}）`;
  }
}

/**
 * 播放页要一集的地址 → { success, url, type, direct, age, message }
 * direct 表示浏览器直接连夸克；relay 为真表示直接连没成功，要求走服务器转发；detail 为真时把真实原因说出来（给站长看）
 */
async function resolveOwn({ movieUrl, fresh = false, relay = false, viewer, origin = '', detail = false }) {
  try {
    const ep = await findEpisode(idOf(movieUrl));
    if (!ep) return { success: false, message: '这一集已经下架了' };
    const address = await getAddress(ep, { fresh, origin });
    const { settings } = await readAccount();
    const direct = address.direct && !relay && settings.mode !== 'relay';
    const notes = [];
    if (detail) {
      notes.push(`用时：${address.steps}`, await describe(address));
      if (!address.direct) notes.push(await describeOpen({ ...ep, own_fid: address.fid }, origin));
      if (!direct && address.type === 'mp4') notes.push(await describeSpeed(ep, address));
    }
    const result = { success: true, type: address.type, message: '获取成功', detail: detail ? notes.filter(Boolean).join('\n') : undefined };
    if (direct) return { ...result, url: address.url, direct: true, age: Math.floor((Date.now() - address.at) / 1000) };
    const who = sign(String(viewer)).slice(0, 12);
    if (!hasRoom(who, settings.relayMax)) return { success: false, message: '现在看的人太多了，请过一会儿再试' };
    // 不等它，用户打开播放器时多半已经取好了
    if (address.type === 'mp4') pull.prepare(fileId(ep, address), sourceOf(ep, address)).catch((e) => console.error('[own] 片头没有取到:', e.message));
    return { ...result, url: relayUrl(ep, who, address.type) };
  } catch (e) {
    console.error('[own] 没拿到播放地址:', e.message);
    if (e.name !== 'QuarkError') return { success: false, message: '没拿到播放地址，请稍后再试' };
    return { success: false, message: e.kind === 'login' && !detail ? '这部片暂时放不了，请联系管理员' : e.message, detail: detail ? e.detail : undefined };
  }
}

const router = express.Router();

/** 后台上传的封面。地址就是内容的指纹，换图地址就会变，可以一直缓存 */
router.get('/cover/:id([0-9a-f]{32})', async (req, res, next) => {
  try {
    const cover = await readCover(req.params.id);
    if (!cover) return res.status(404).set('Cache-Control', 'no-store').end();
    res.set({ 'Content-Type': cover.type, 'Cache-Control': 'public, max-age=31536000, immutable' }).end(cover.data);
  } catch (e) {
    next(e);
  }
});

router.get('/stream/:ticket/:name', async (req, res) => {
  const stop = (status) => res.status(status).set('Cache-Control', 'no-store').end();
  try {
    const ticket = readTicket(req.params.ticket);
    const { u, s } = req.query;
    if (!ticket || (req.params.name === 'part' && !same(String(s || ''), sign(req.params.ticket + u)))) return stop(403);
    const ep = await findEpisode(ticket.e);
    if (!ep) return stop(404);

    let address = await getAddress(ep);
    const isPart = req.params.name === 'part';
    const target = () => (isPart ? Buffer.from(String(u), 'base64url').toString() : address.url);
    // 让 nginx 也边收边发，不要先存到硬盘
    res.set({ 'Cache-Control': 'private, no-store', 'X-Accel-Buffering': 'no' });
    if (!isPart && address.type === 'mp4') {
      const onData = () => watching.set(ticket.v, Date.now());
      return await pull.send(req, res, { id: fileId(ep, address), source: sourceOf(ep, address), onData });
    }
    let upstream;
    try {
      upstream = await fetchSurely(target(), address, req.headers.range);
    } catch (e) {
      if (!e.response || e.response.status === 416) throw e;
      e.response.data.destroy();
      address = await renew(ep, address); // 地址过期了，换新的再取一次
      upstream = await fetchSurely(target(), address, req.headers.range);
    }
    watching.set(ticket.v, Date.now());
    if (/mpegurl/i.test(upstream.headers['content-type'] || '') || /\.m3u8(\?|$)/i.test(target())) {
      return res.type('application/vnd.apple.mpegurl').send(rewritePlaylist(await readText(upstream.data), target(), req.params.ticket));
    }
    for (const name of PASS_HEADERS) if (upstream.headers[name]) res.set(name, upstream.headers[name]);
    if (/octet-stream/.test(upstream.headers['content-type'] || 'octet-stream')) res.set('Content-Type', 'video/mp4');
    res.status(upstream.status);
    upstream.data.on('data', () => watching.set(ticket.v, Date.now()));
    pipeline(upstream.data, res, () => {}); // 用户关掉页面时两边一起断开
  } catch (e) {
    if (res.headersSent) return res.destroy();
    const status = e.response && e.response.status;
    if (e.response && e.response.data && e.response.data.destroy) e.response.data.destroy();
    if (status !== 416) console.error('[own] 转发失败:', e.message);
    stop(status === 416 ? 416 : 502);
  }
});

module.exports = { resolveOwn, router };
