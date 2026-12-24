// QQ 音乐第三方接口的唯一出入口。换音源时，只要另写一个提供同样方法的文件。
import './log.js';
import * as sdk from '@sansenjian/qq-music-api/sdk';
import { songListDetail, getUserPlaylists } from '@sansenjian/qq-music-api/services';

const MUSICU = 'https://u.y.qq.com/cgi-bin/musicu.fcg';
const HEADERS = { Referer: 'https://y.qq.com/', 'User-Agent': 'Mozilla/5.0' };
const TIMEOUT = 12000;

export class SourceError extends Error {}

const text = (v) => String(v ?? '').replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[n]);

// 新旧两代接口的歌曲字段不同，这里统一成一种。
export function toSong(raw) {
  const s = raw?.songInfo || raw?.track_info || raw || {};
  const mid = s.songmid || s.mid;
  if (typeof mid !== 'string' || !/^\w+$/.test(mid)) return null;
  const singers = Array.isArray(s.singer) ? s.singer : [];
  return {
    id: 'qq:' + mid,
    mid,
    media: s.file?.media_mid || s.strMediaMid || s.media_mid || '',
    name: text(s.songname || s.title || s.name) || '未知歌曲',
    artist: singers.map((x) => text(x.name || x.title)).filter(Boolean).join(' / ') || '未知歌手',
    singerMid: singers[0]?.mid || '',
    album: text(s.albumname || s.album?.title || s.album?.name),
    albumMid: s.albummid || s.album?.mid || '',
    dur: Number(s.interval) || 0,
  };
}
const songs = (list) => (Array.isArray(list) ? list.map(toSong).filter(Boolean) : []);

const withTimeout = (p) => {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new SourceError('QQ 音乐响应超时')), TIMEOUT); })])
    .finally(() => clearTimeout(t));
};

async function searchNew(key, page) {
  const r = await fetch(MUSICU, {
    method: 'POST',
    headers: { ...HEADERS, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT),
    body: JSON.stringify({
      comm: { ct: 19, cv: 1859, uin: '0' },
      req: {
        module: 'music.search.SearchCgiService',
        method: 'DoSearchForQQMusicDesktop',
        param: { grp: 1, num_per_page: 30, page_num: page, query: key, search_type: 0 },
      },
    }),
  });
  if (!r.ok) throw new SourceError('QQ 音乐返回 ' + r.status);
  return songs((await r.json())?.req?.data?.body?.song?.list);
}
async function searchOld(key, page) {
  const r = await withTimeout(sdk.search({ key, limit: 30, page }));
  if (r.status >= 400) throw new SourceError('QQ 音乐搜索接口出错');
  return songs(r.body?.response?.data?.song?.list);
}

export async function search(key, page = 1) {
  let error;
  for (const f of [searchNew, searchOld]) {
    try {
      const list = await f(key, page);
      if (list.length) return list;
    } catch (e) { error = e; }
  }
  if (error) throw new SourceError('连不上 QQ 音乐，或接口已变化');
  return [];
}

// 按账号本身的权限取播放地址：登录后先试高音质，没有再降级。
export async function playUrl(mid, media, cookie) {
  let reason = '';
  for (const quality of cookie ? ['320', '128', 'm4a'] : ['128', 'm4a']) {
    const r = await withTimeout(sdk.getMusicPlay({ songmid: mid, mediaId: media || undefined, quality, cookie: cookie || undefined }));
    if (r.status >= 400) { reason = '连不上 QQ 音乐'; continue; }
    const hit = r.body?.data?.playUrl?.[mid];
    if (hit?.url) return hit.url;
    reason = cookie ? '这首歌没有播放权限，可能要会员、已下架，或限制了服务器所在地区' : '这首歌要登录 QQ 音乐后才能播放';
  }
  throw new SourceError(reason);
}

export async function lyric(mid, cookie) {
  const r = await withTimeout(sdk.getLyric({ songmid: mid, cookie: cookie || undefined }));
  const v = r.body?.response?.lyric;
  return typeof v === 'string' ? text(v) : '';
}

export function picture(kind, mid, size) {
  const code = kind === 'singer' ? 'T001' : 'T002';
  return `https://y.gtimg.cn/music/photo_new/${code}R${size}x${size}M000${mid}.jpg`;
}

export async function loginStart() {
  const r = await withTimeout(sdk.getQQLoginQr());
  if (r.status !== 200 || !r.body?.img) throw new SourceError('拿不到登录二维码，请稍后再试');
  return { img: r.body.img, ptqrtoken: r.body.ptqrtoken, qrsig: r.body.qrsig };
}
export async function loginCheck({ ptqrtoken, qrsig }) {
  const r = await sdk.checkQQLoginQr({ ptqrtoken, qrsig });
  if (r.status !== 200) throw new SourceError('登录没有成功，请刷新二维码重试');
  if (r.body.isOk) return { state: 'ok', cookie: r.body.session.cookie };
  return { state: r.body.refresh ? 'expired' : 'waiting' };
}

const uinOf = (cookie) => (/(?:^|;\s*)uin=o?0*(\d+)/.exec(cookie || '') || [])[1] || '';
export async function playlists(cookie) {
  const uin = uinOf(cookie);
  if (!uin) return [];
  const r = await withTimeout(getUserPlaylists({ uin, limit: 60, cookie }));
  if (r.status !== 200) throw new SourceError('读不到你的 QQ 音乐歌单');
  return (r.body?.response?.data?.playlists || []).map((p) => ({
    id: String(p.dissid || p.disstid || p.tid || p.id || ''),
    name: text(p.title || p.dissname || p.diss_name || p.name),
    count: Number(p.song_cnt ?? p.songnum ?? p.song_count ?? parseInt(p.subtitle, 10)) || 0,
  })).filter((p) => /^\d+$/.test(p.id) && p.name);
}
export async function playlist(id, cookie) {
  const r = await withTimeout(songListDetail({ params: { disstid: id }, option: cookie ? { headers: { Cookie: cookie } } : {} }));
  if (r.status !== 200) throw new SourceError('读不到这个歌单');
  return songs(r.body?.response?.cdlist?.[0]?.songlist);
}
