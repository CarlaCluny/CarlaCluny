/**
 * 夸克网盘接口
 * ------------------------------------------------------------
 * 夸克没有公开的接口，这里用的是它网页版自己在用的那些；夸克改版后可能要跟着改。
 * 只管和夸克打交道，不碰数据库。jar 是一份登录状态 { cookie }，夸克下发新值时直接更新在里面。
 */
const { setTimeout: sleep } = require('timers/promises');
const { safeRequest } = require('./urlGuard');

const DRIVE = (process.env.QUARK_DRIVE_URL || 'https://drive-pc.quark.cn') + '/1/clouddrive';
const LOGIN = (process.env.QUARK_LOGIN_URL || 'https://uop.quark.cn') + '/cas/ajax';
const PAN = process.env.QUARK_PAN_URL || 'https://pan.quark.cn';
// 取播放、下载地址要用它客户端的标识，用普通浏览器的会被拒绝
const CLIENT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) quark-cloud-drive/2.5.20 Chrome/100.0.4896.160 Electron/18.3.5.4-b478491100 Safari/537.36 Channel/pckk_other_ch';
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const VIDEO = /\.(mp4|m4v|mkv|mov|avi|flv|wmv|ts|m2ts|webm|rmvb|rm|mpg|mpeg|3gp)$/i;
const MAX_FOLDERS = 60;
const MAX_VIDEOS = 1000;

/** kind：login 登录失效，own 分享就是这个账号自己的，gone 文件或分享没了，network 连不上夸克，notready 还没有播放地址，其他为空 */
class QuarkError extends Error {
  constructor(message, kind = '') {
    super(message);
    this.name = 'QuarkError';
    this.kind = kind;
  }
}

const KNOWN = {
  31001: ['夸克登录已失效，请重新登录', 'login'],
  31004: ['夸克登录已失效，请重新登录', 'login'],
  32003: ['夸克网盘空间满了，清理一下再试'],
  41004: ['分享里的文件已经被删除了', 'gone'],
  41006: ['分享不存在，检查一下链接', 'gone'],
  41007: ['提取码不对'],
  41008: ['这个分享需要提取码，或者提取码不对'],
  41016: ['分享页面过期了，请再试一次'],
  41017: ['这是这个夸克账号自己的分享', 'own']
};

function explain(status, body) {
  const known = KNOWN[body.code];
  if (known) return new QuarkError(...known);
  const text = String(body.message || '').slice(0, 120);
  if (status === 401 || /require login/i.test(text)) return new QuarkError(...KNOWN[31001]);
  if (/提取码|passcode/i.test(text)) return new QuarkError('提取码不对');
  if (/自己的分享|自己分享/.test(text)) return new QuarkError(...KNOWN[41017]);
  if (/not ?found|不存在|已删除/i.test(text)) return new QuarkError('文件不存在或已被删除', 'gone');
  return new QuarkError(`夸克返回：${text || '未知错误'}（${body.code || status}）`);
}

/** 把响应里的 Set-Cookie 并进登录状态 */
function mergeCookies(cookie, setCookie) {
  const all = new Map();
  for (const part of String(cookie || '').split(';')) {
    const cut = part.indexOf('=');
    if (cut > 0) all.set(part.slice(0, cut).trim(), part.slice(cut + 1).trim());
  }
  for (const line of [].concat(setCookie || [])) {
    const [pair] = line.split(';');
    const cut = pair.indexOf('=');
    if (cut < 1) continue;
    const [name, value] = [pair.slice(0, cut).trim(), pair.slice(cut + 1).trim()];
    if (value) all.set(name, value);
    else all.delete(name);
  }
  return [...all].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function call(url, { method = 'GET', query = {}, data, jar } = {}) {
  const target = new URL(url);
  for (const [k, v] of Object.entries(query)) target.searchParams.set(k, v);
  let response;
  try {
    response = await safeRequest(target.href, {
      method,
      data,
      timeout: 15000,
      reuse: true,
      headers: {
        Accept: 'application/json, text/plain, */*',
        'User-Agent': CLIENT_UA,
        Origin: 'https://pan.quark.cn',
        Referer: 'https://pan.quark.cn/',
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(jar && jar.cookie ? { Cookie: jar.cookie } : {})
      }
    });
  } catch (e) {
    if (!e.response) {
      console.error('[quark] 请求没有成功:', target.pathname, e.message);
      throw new QuarkError('服务器连不上夸克，请稍后再试', 'network');
    }
    response = e.response;
  }
  if (jar) jar.cookie = mergeCookies(jar.cookie, response.headers['set-cookie']);
  const body = response.data && typeof response.data === 'object' ? response.data : {};
  return { status: response.status, body };
}

/** 网盘接口：统一带上固定参数，code 不是 0 就是失败 */
async function drive(path, options = {}) {
  const { status, body } = await call(DRIVE + path, { ...options, query: { pr: 'ucpro', fr: 'pc', ...options.query } });
  if (status >= 400 || body.code || !('data' in body)) throw explain(status, body);
  return body;
}

// ---------- 登录 ----------

/** 取一个登录二维码 → { token, url }，url 是二维码的内容 */
async function startLogin() {
  const { body } = await call(LOGIN + '/getTokenForQrcodeLogin', { query: { client_id: 532, v: '1.2' } });
  const token = body.data && body.data.members && body.data.members.token;
  if (!token) throw new QuarkError('没拿到登录二维码，请稍后再试');
  const url = new URL('https://su.quark.cn/4_eMHBJ');
  const params = {
    token,
    client_id: '532',
    ssb: 'weblogin',
    uc_param_str: '',
    uc_biz_str: 'S:custom|OPT:SAREA@0|OPT:IMMERSIVE@1|OPT:BACK_BTN_STYLE@0'
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return { token, url: url.href };
}

/** 看扫码结果：还没扫返回 null，二维码过期抛错，登录成功返回 { jar, nickname } */
async function checkLogin(token) {
  const { body } = await call(LOGIN + '/getServiceTicketByQrcodeToken', { query: { client_id: 532, v: '1.2', token } });
  const ticket = body.data && body.data.members && body.data.members.service_ticket;
  if (!ticket) {
    if (Number(body.status) === 50004001) return null;
    throw new QuarkError('二维码过期了，请重新获取');
  }
  const jar = { cookie: '' };
  const { nickname } = await whoAmI(jar, { st: ticket, lw: 'scan' });
  return { jar, nickname };
}

/** 确认登录状态能用，并让夸克把网盘需要的其余凭据发下来 */
async function whoAmI(jar, query = { fr: 'pc', platform: 'pc' }) {
  const { body } = await call(PAN + '/account/info', { query, jar });
  await drive('/config', { jar });
  return { nickname: String((body.data && body.data.nickname) || '夸克用户').slice(0, 60) };
}

/** 空间用了多少 → { used, total, member } */
async function capacity(jar) {
  const { data } = await drive('/member', { jar, query: { fetch_subscribe: 'true', _ch: 'home' } });
  return { used: Number(data.use_capacity) || 0, total: Number(data.total_capacity) || 0, member: String(data.member_type || '') };
}

// ---------- 分享 ----------

/** 从粘贴的整段文字里认出分享 → { id, passcode, dir } */
function parseShare(text, passcode) {
  const raw = String(text || '');
  const link = /pan\.quark\.cn\/s\/([A-Za-z0-9_-]{4,64})([^\s\u4e00-\u9fa5]*)/.exec(raw);
  if (!link) throw new QuarkError('没认出夸克分享链接，应该是 https://pan.quark.cn/s/ 开头');
  // 打开某个子文件夹后复制的链接，末尾带着那个文件夹
  const dir = /#\/list\/share(?:\/[^/?#\s]*)*\/([0-9a-f]{32})/.exec(link[2]);
  const code = String(passcode || '').trim() || (/[?&]pwd=([A-Za-z0-9]+)/.exec(link[2]) || /(?:提取码|访问码|密码)\s*[：:]?\s*([A-Za-z0-9]{2,12})/.exec(raw) || [])[1] || '';
  if (code && !/^[A-Za-z0-9]{2,12}$/.test(code)) throw new QuarkError('提取码只能是字母和数字');
  return { id: link[1], passcode: code, dir: dir ? dir[1] : '0' };
}

/** 打开分享 → { stoken, title } */
async function openShare({ id, passcode }, jar) {
  const { data } = await drive('/share/sharepage/token', {
    method: 'POST',
    jar,
    data: { pwd_id: id, passcode: passcode || '', support_visit_limit_private_share: true }
  });
  if (!data || !data.stoken) throw new QuarkError('打不开这个分享，检查一下链接和提取码');
  return { stoken: data.stoken, title: String(data.title || '') };
}

async function shareFolder(share, stoken, dir, jar) {
  const files = [];
  for (let page = 1; page <= 20; page++) {
    const { data, metadata } = await drive('/share/sharepage/detail', {
      jar,
      query: {
        ver: 2, pwd_id: share.id, stoken, pdir_fid: dir, force: 0, _page: page, _size: 100,
        _fetch_banner: 0, _fetch_share: 0, _fetch_total: 1, _sort: 'file_type:asc,file_name:asc'
      }
    });
    const list = (data && data.list) || [];
    files.push(...list);
    if (!list.length || files.length >= Number((metadata || {})._total || 0)) break;
  }
  return files;
}

const isFolder = (f) => f.dir === true || f.file === false;

/** 找出分享里的全部视频（包括子文件夹） → [{ fid, dir, folder, name, size }] */
async function listVideos(share, stoken, jar) {
  const videos = [];
  const queue = [{ fid: share.dir || '0', path: '' }];
  for (let i = 0; i < queue.length && i < MAX_FOLDERS && videos.length < MAX_VIDEOS; i++) {
    const { fid, path } = queue[i];
    for (const f of await shareFolder(share, stoken, fid, jar)) {
      const name = String(f.file_name || '');
      if (isFolder(f)) queue.push({ fid: f.fid, path: path ? `${path}/${name}` : name });
      else if (VIDEO.test(name)) videos.push({ fid: f.fid, dir: fid, folder: path, name, size: Number(f.size) || 0 });
    }
  }
  return videos.slice(0, MAX_VIDEOS);
}

const openFolders = new Map(); // 打开过的分享文件夹 -> { at, stoken, files }
const FOLDER_KEEP = 10 * 60 * 1000;

/** 打开分享里的一个文件夹，连着存几集时不用每集都重新打开 */
async function openFolder(share, dir, jar, fresh) {
  const key = [share.id, share.passcode, dir].join('|');
  const hit = openFolders.get(key);
  if (hit && !fresh && Date.now() - hit.at < FOLDER_KEEP) return { ...hit, old: true };
  const { stoken } = await openShare(share, jar);
  const opened = { at: Date.now(), stoken, files: await shareFolder(share, stoken, dir, jar) };
  if (openFolders.size >= 50) openFolders.delete(openFolders.keys().next().value);
  openFolders.set(key, opened);
  return opened;
}

/** 把分享里的一个文件存到自己的网盘，返回存下的文件 ID */
async function saveFile(share, { dir, fid }, jar, fresh = false) {
  const { stoken, files, old } = await openFolder(share, dir, jar, fresh);
  const file = files.find((f) => f.fid === fid);
  if (!file) {
    if (old) return saveFile(share, { dir, fid }, jar, true);
    throw new QuarkError('分享里已经没有这个文件了', 'gone');
  }
  let task;
  try {
    ({ data: task } = await drive('/share/sharepage/save', {
      method: 'POST',
      jar,
      data: {
        fid_list: [fid], fid_token_list: [file.share_fid_token], to_pdir_fid: '',
        pwd_id: share.id, stoken, pdir_fid: dir, scene: 'link'
      }
    }));
  } catch (e) {
    // 之前打开的可能过期了，重新打开再试一次
    if (!old || ['login', 'own', 'network'].includes(e.kind)) throw e;
    return saveFile(share, { dir, fid }, jar, true);
  }
  const until = Date.now() + 25000;
  for (let n = 0; Date.now() < until; n++) {
    await sleep(Math.min(200 + n * 100, 1000));
    const { data } = await drive('/task', { jar, query: { task_id: task.task_id, retry_index: n } });
    const status = Number(data.status);
    const [saved] = (data.save_as && data.save_as.save_as_top_fids) || [];
    if (status === 2 && saved) return saved;
    if (status === 2 || status === 3) throw new QuarkError('转存到网盘没有成功，请稍后再试');
  }
  throw new QuarkError('夸克转存太慢，过一会儿再试');
}

/** 文件还在不在自己的网盘里 */
async function exists(fid, jar) {
  try {
    const { data } = await drive('/file/info', { jar, query: { fid } });
    return !!data && data.fid === fid;
  } catch (e) {
    if (e.kind === 'login' || e.kind === 'network') throw e;
    return false;
  }
}

/** 在自己的网盘里按文件名和大小找 */
async function findFile({ name, size }, jar) {
  const { data } = await drive('/file/search', {
    jar,
    query: { q: name, _page: 1, _size: 50, _fetch_total: 1, _sort: 'file_type:desc,updated_at:desc', _is_hl: 0 }
  });
  const hit = ((data && data.list) || []).find((f) => !isFolder(f) && f.file_name === name && Number(f.size) === Number(size));
  if (!hit) throw new QuarkError('在这个夸克账号里没找到原文件', 'gone');
  return hit.fid;
}

// ---------- 播放 ----------

/** 两个取播放地址的接口，前一个没给地址就问后一个 */
const PLAY_WAYS = [
  ['/file/v2/play/project', { resolutions: 'low,normal,high,super,2k,4k', supports: 'fmp4_av,m3u8,dolby_vision' }],
  ['/file/v2/play', { resolutions: 'normal,low,high,super,2k,4k', supports: 'fmp4,m3u8' }]
];

/** 没给地址时，把夸克说的每个清晰度的情况原样记下来 */
function playNote(list) {
  if (!list.length) return '没有列出任何清晰度';
  return list
    .map((v) => [v.resolution, v.trans_status, v.accessable === undefined ? '' : `accessable=${v.accessable}`, v.member_right || v.right].filter(Boolean).join(' '))
    .join('，');
}

/** 一个接口给出的能放的地址，最合适的在最前面；没有时抛出 notready，内容是夸克的原话 */
async function playList(fid, jar, way) {
  const [path, want] = PLAY_WAYS[way];
  const { data } = await drive(path, { method: 'POST', jar, data: { fid, ...want } });
  const list = (data && data.video_list) || [];
  const ready = list
    .filter((v) => v.video_info && v.video_info.url)
    .map(({ video_info: v, ...item }) => ({
      way,
      url: v.url,
      name: item.resolution || v.resolution || '',
      m3u8: /m3u8|mpegurl|hls/i.test(`${v.url.split('?')[0]} ${v.format} ${v.hls_type || ''}`),
      height: Math.min(Number(v.height) || 0, Number(v.width) || 0),
      duration: Number(v.duration) || 0,
      finish: v.finish,
      codec: [v.codec, v.audio && v.audio.codec].filter(Boolean).join('+'),
      common: !/hevc|h\.?265|av1|dolby|dvh/i.test(`${v.codec} ${item.resolution} ${item.video_func_type}`)
    }));
  if (!ready.length) throw new QuarkError(playNote(list), 'notready');
  // 先要所有浏览器都能放的编码，再要已经转完的，最后挑 1080p 以内最清楚的
  return ready.sort((a, b) => b.common - a.common || (a.finish === false) - (b.finish === false) || (a.height > 1080) - (b.height > 1080) || b.height - a.height);
}

/**
 * 夸克转码好的在线播放地址。like 是以前试出来浏览器能直接打开的那一种（同一个接口、同一个域名），有就优先用。
 * 没有时抛出 kind 为 notready 的错误，内容是夸克的原话
 */
async function transcoded(fid, jar, like = null) {
  const notes = [];
  for (const way of like && like.way ? [1, 0] : [0, 1]) {
    try {
      const list = await playList(fid, jar, way);
      return (like && list.find((v) => v.common && v.way === like.way && v.m3u8 === like.m3u8 && new URL(v.url).hostname === like.host)) || list[0];
    } catch (e) {
      if (e.kind && e.kind !== 'notready') throw e;
      notes.push(e.message);
    }
  }
  throw new QuarkError(notes.join('；').slice(0, 400), 'notready');
}

/** 带着登录信息取视频用的请求头，只在服务器上用，不能发给浏览器 */
const loginHeaders = (jar) => ({ Cookie: jar.cookie, Referer: 'https://pan.quark.cn/', 'User-Agent': CLIENT_UA });

/** 原文件的下载地址 → { url, headers }，必须带着登录信息取，只能由服务器转发 */
async function original(fid, jar) {
  const { data } = await drive('/file/download', { method: 'POST', jar, data: { fids: [fid] } });
  const [file] = Array.isArray(data) ? data : [];
  if (!file || !file.download_url) throw new QuarkError('没拿到文件地址，请稍后再试');
  return { url: file.download_url, headers: loginHeaders(jar) };
}

module.exports = {
  BROWSER_UA, QuarkError, mergeCookies, startLogin, checkLogin, whoAmI, capacity,
  parseShare, openShare, listVideos, saveFile, exists, findFile, playList, transcoded, original, loginHeaders
};
