// ChKSz 接口（api.chksz.com）：QQ 音乐和网易云两条线路，取播放地址、搜索、歌词、封面。
// 密钥只从环境变量 CHKSZ_KEY 读取，不进代码、网页和日志。
// 网易云歌曲的编号写成 wy_数字，和 QQ 音乐的编号区分开。
import { SourceError, toSong } from './qq.js';

const API = 'https://api.chksz.com/api/';
const PRIVATE = /^(localhost$|\[|0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.(local|internal)$/i;

// 播放地址来自第三方，只接受公网网址，免得服务器被引去访问内网。
export function publicUrl(v) {
  let u;
  try { u = new URL(v); } catch { return ''; }
  return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !PRIVATE.test(u.hostname) ? u.href : '';
}

const wyId = (mid) => (/^wy_(\d+)$/.exec(mid) || [])[1];
const plain = (v) => String(v || '').toLowerCase().replace(/\s+/g, '');
const REST = 60e3; // 某个接口连续两次出故障后，先歇一分钟再试

export function createChksz(key, request = fetch) {
  const covers = new Map(), lyrics = new Map(), down = new Map();
  const put = (m, k, v) => { if (m.size > 3000) m.clear(); m.set(k, v); };

  async function call(name, params) {
    const bad = down.get(name) || { n: 0, until: 0 };
    if (bad.until > Date.now()) throw new SourceError('ChKSz 这条线路正在维护，请稍后再试');
    let r, body;
    try {
      r = await request(API + name + '?' + new URLSearchParams({ ...params, apikey: key }), { signal: AbortSignal.timeout(15000) });
      body = await r.json();
    } catch { /* 下面统一报错 */ }
    const code = Number(body?.code) || (r && !r.ok ? r.status : 0);
    if (code && code < 500) down.delete(name);
    if (code === 200) return body;
    if (code === 401) throw new SourceError('ChKSz 密钥无效或已失效');
    if (code === 403 || code === 429) throw new SourceError('ChKSz 调用太频繁或次数用完，请稍后再试');
    if (!code || code >= 500) { down.set(name, { n: bad.n + 1, until: bad.n ? Date.now() + REST : 0 }); throw new SourceError('ChKSz 这条线路暂时故障，请稍后再试'); }
    throw new SourceError('ChKSz 接口出错，状态 ' + code);
  }
  const wySongs = async (word) => ((await call('163_search', { keyword: word, limit: '30' })).data?.songs || []).filter((s) => /^\d+$/.test(s.id)).map((s) => {
    const mid = 'wy_' + s.id;
    if (s.picUrl) put(covers, mid, s.picUrl);
    return {
      id: 'wy:' + s.id, mid, media: '', name: String(s.name || '未知歌曲'), artist: String(s.artists || '未知歌手').split('/').join(' / '),
      singerMid: '', album: String(s.album || ''), albumMid: mid, dur: Math.round((Number(s.duration) || 0) / 1000),
    };
  });
  const wyDetail = async (mid, level) => {
    const d = (await call('163_music', { id: wyId(mid), level })).data || {};
    if (d.picUrl) put(covers, mid, d.picUrl);
    return d;
  };

  const me = {
    async searchQQ(word) {
      const list = (await call('qq_music', { msg: word, num: '30' })).list;
      return (Array.isArray(list) ? list : []).map((s) => {
        const song = toSong({ mid: s.mid, name: s.name, album: { name: s.album } });
        return song && { ...song, artist: String(s.singer || '未知歌手') };
      }).filter(Boolean);
    },
    searchWy: wySongs,
    async playUrl(mid) {
      let last = new SourceError('ChKSz 没有这首歌的播放地址');
      for (const [size, level] of [['320k', 'exhigh'], ['128k', 'standard']]) {
        const d = wyId(mid) ? await wyDetail(mid, level) : await call('qq_music', { mid, size }).catch((e) => {
          if (!/状态 4/.test(e.message)) throw e;   // 只有这一档音质没有时才降级
          last = e; return {};
        });
        if (d.lrc) put(lyrics, mid, String(d.lrc));
        const url = publicUrl(d.url);
        if (url) return url;
      }
      throw last;
    },
    // 在网易云找同一首：歌名、歌手都要一致，时长相差不超过 3 秒，免得放成翻唱。
    async twin({ name, artist, dur } = {}) {
      if (!name || !artist) return '';
      const who = plain(artist.split(' / ')[0]);
      return (await wySongs(name + ' ' + artist.split(' / ')[0])).find((s) => plain(s.name) === plain(name)
        && s.artist.split(' / ').some((a) => plain(a) === who) && (!dur || Math.abs(s.dur - dur) <= 3))?.mid || '';
    },
    async lyric(mid) {
      if (lyrics.has(mid) || !wyId(mid)) return lyrics.get(mid) || '';
      const lrc = String((await call('163_lyric', { id: wyId(mid) })).data?.lrc || '');
      put(lyrics, mid, lrc);
      return lrc;
    },
    async cover(mid, size) {
      if (!covers.has(mid)) await wyDetail(mid, 'standard');
      const url = publicUrl(covers.get(mid));
      return url && url.replace(/^http:/, 'https:').replace(/\?.*$/, '') + `?param=${size}y${size}`;
    },
  };
  return me;
}

// 依次试几种办法，都不行时报第一个原因。
async function firstOf(...ways) {
  let error, empty;
  for (const f of ways) {
    try { const v = await f(); if (v?.length) return v; empty ??= v; } catch (e) { error ??= e; }
  }
  if (empty !== undefined || !error) return empty;
  throw error;
}

export function withChksz(qq, key, request) {
  if (!key) return qq;
  const ck = createChksz(key, request);
  return {
    ...qq,
    // QQ 自己的搜索带歌手海报和时长，所以排第一。
    search: (word, page) => firstOf(() => qq.search(word, page), () => ck.searchQQ(word), () => ck.searchWy(word)),
    searchWy: (word) => ck.searchWy(word),
    async playUrl(mid, media, cookie, info) {
      if (wyId(mid)) return ck.playUrl(mid);
      const url = await firstOf(() => ck.playUrl(mid), () => qq.playUrl(mid, media, cookie), async () => { const t = await ck.twin(info); if (!t) throw new SourceError('没有同一首'); return ck.playUrl(t); });
      if (!url) throw new SourceError('没有这首歌的播放地址');
      return url;
    },
    lyric: async (mid, cookie) => (await (wyId(mid) ? ck.lyric(mid) : firstOf(() => qq.lyric(mid, cookie), () => ck.lyric(mid)))) || '',
    picture: (kind, mid, size) => (wyId(mid) ? ck.cover(mid, size) : qq.picture(kind, mid, size)),
  };
}
