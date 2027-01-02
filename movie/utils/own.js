/**
 * 自有资源
 * ------------------------------------------------------------
 * 站长在后台登录自己的夸克账号，填分享链接和提取码，一个分享就是一部片。
 * 播放时用这个账号取地址：
 *   1. 第一次播放某一集时把它转存到自己的网盘（夸克只给自己网盘里的文件出播放地址）
 *   2. 优先用夸克转码好的地址，浏览器直接连夸克播，不占服务器带宽
 *   3. 直接连不通时才由服务器转发（utils/relay.js），同时转发的人数有上限
 * 前后端都把它当成一个叫 own 的采集源，影片字段和采集源一样。
 */
const crypto = require('crypto');
const { setTimeout: sleep } = require('timers/promises');
const { db } = require('../db/index');
const { createTables, hourly } = require('./schema');
const { quickRequest } = require('./urlGuard');
const { get: secret } = require('./secrets');
const { OWN_SOURCE } = require('./vip');
const { toEpisodes, guessName } = require('./episodes');
const { toEntry, rank } = require('./match');
const quark = require('./quark');

const { QuarkError } = quark;
const PAGE_SIZE = 24;
const ADDRESS_KEEP = 30 * 60 * 1000;
const PLAIN_VIDEO = /\.(mp4|m4v|webm)$/i; // 没转码时浏览器也能直接放的
const DEFAULTS = { title: '自有资源', mode: 'auto', relayMax: 5 };
/** 后台能填的影片资料 */
const FIELDS = { name: 200, pic: 1000, type_name: 50, year: 10, area: 50, remarks: 50, actor: 1000, director: 300, content: 5000 };

const query = (sql, params) => db.promise().query(sql, params);
const isOwn = (api) => api === OWN_SOURCE;
let ready = false;

// ---------- 夸克账号 ----------

const KEY = crypto.createHash('sha256').update(secret('QUARK_COOKIE_KEY')).digest();

/** 登录状态等于账号本身，加密后再存，数据库备份流出去也用不了 */
function seal(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}

function unseal(raw) {
  try {
    const buf = Buffer.from(String(raw || ''), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(-16));
    return Buffer.concat([d.update(buf.subarray(12, -16)), d.final()]).toString('utf8');
  } catch (e) {
    return ''; // 没登录过，或者服务器密钥换了
  }
}

async function readAccount() {
  const [[row = {}]] = await query('SELECT cookie, nickname, expired, settings FROM quark_account WHERE id = 1');
  let settings = {};
  try {
    settings = JSON.parse(row.settings || '{}');
  } catch (e) {
    /* 用默认设置 */
  }
  return { cookie: unseal(row.cookie), nickname: row.nickname || '', expired: Number(row.expired) === 1, settings: { ...DEFAULTS, ...settings } };
}

async function saveAccount(fields) {
  const names = Object.keys(fields);
  await query(
    `INSERT INTO quark_account (id, ${names.join(', ')}) VALUES (1, ${names.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ` +
      names.map((n) => `${n} = VALUES(${n})`).join(', '),
    Object.values(fields)
  );
  forgetShelf();
}

const signIn = ({ jar, nickname }) => saveAccount({ cookie: seal(jar.cookie), nickname, expired: 0 });
const signOut = () => saveAccount({ cookie: '', nickname: '', expired: 0 });

/** 用已登录的账号做事；夸克换发的凭据会存下来，登录失效会记下来给后台看 */
async function withAccount(work) {
  const { cookie } = await readAccount();
  if (!cookie) throw new QuarkError('还没有登录夸克账号', 'login');
  const jar = { cookie };
  try {
    return await work(jar);
  } catch (e) {
    if (e.kind === 'login') await query('UPDATE quark_account SET expired = 1 WHERE id = 1');
    throw e;
  } finally {
    // 中途重新登录过就不覆盖新的
    if (jar.cookie !== cookie && (await readAccount()).cookie === cookie) await query('UPDATE quark_account SET cookie = ? WHERE id = 1', [seal(jar.cookie)]);
  }
}

// ---------- 影片 ----------

let shelf = null; // { at, settings, vods }，全部上架的影片，不含每一集
const forgetShelf = () => (shelf = null);

async function readShelf() {
  if (!ready) return { settings: DEFAULTS, vods: [] };
  if (shelf && Date.now() - shelf.at < 60 * 1000) return shelf;
  const { settings } = await readAccount();
  const [rows] = await query(
    'SELECT v.*, (SELECT COUNT(*) FROM own_episodes e WHERE e.vod_id = v.id) AS episodes FROM own_vods v WHERE v.online = 1 ORDER BY v.updated_at DESC, v.id DESC'
  );
  shelf = { at: Date.now(), settings, vods: rows.filter((r) => r.episodes > 0) };
  return shelf;
}

/** 换成采集源的字段名 */
function toVod(row) {
  return {
    vod_id: row.id,
    vod_name: row.name,
    vod_pic: row.pic || '',
    type_id: OWN_SOURCE,
    type_name: row.type_name || '',
    vod_year: row.year || '',
    vod_area: row.area || '',
    vod_remarks: row.remarks || (row.episodes > 1 ? `共${row.episodes}集` : ''),
    vod_actor: row.actor || '',
    vod_director: row.director || '',
    vod_content: row.content || ''
  };
}

/** 片名模糊匹配；演员名要写对 */
async function search(vods, word) {
  if (!word) return { found: vods };
  const byId = new Map(vods.map((v) => [v.id, v]));
  const { ids, near } = await rank(word, vods.map((v) => toEntry(v.id, v.name)));
  const actors = vods.filter((v) => (v.actor || '').toLowerCase().includes(word.toLowerCase()));
  const named = near && actors.length ? [] : ids.map((id) => byId.get(id));
  return { found: [...new Set([...named, ...actors])], near: near && !actors.length };
}

/** 和采集源的 getList 返回一样的内容 */
async function list({ keyword = '', page = 1 } = {}) {
  const { vods } = await readShelf();
  const { found, near } = await search(vods, String(keyword).trim());
  const start = (Math.max(1, Number(page) || 1) - 1) * PAGE_SIZE;
  return { list: found.slice(start, start + PAGE_SIZE).map(toVod), total: found.length, pagecount: Math.ceil(found.length / PAGE_SIZE), near, more: found.length > start + PAGE_SIZE };
}

/** 前台要不要显示这一栏：{ title, …第一页 }，没有上架的影片时为空 */
async function shown() {
  try {
    const { settings, vods } = await readShelf();
    return vods.length ? { title: settings.title, ...(await list()) } : undefined;
  } catch (e) {
    console.error('[own] 读取自有资源失败:', e.message);
    return undefined;
  }
}

/** 和采集源的 getVod 返回一样的内容 */
async function getOwnVod(id) {
  if (!ready) return { vod: null };
  const [[row]] = await query('SELECT * FROM own_vods WHERE id = ? AND online = 1', [id]);
  if (!row) return { vod: null };
  const [episodes] = await query('SELECT id, title FROM own_episodes WHERE vod_id = ? ORDER BY sort', [id]);
  return {
    vod: {
      ...toVod({ ...row, episodes: episodes.length }),
      vod_play_from: 'quark',
      vod_play_url: episodes.map((e) => `${e.title}$own:${e.id}`).join('#')
    }
  };
}

// ---------- 后台管理 ----------

/** 读分享 → { share, name, episodes }。登录着就带上账号，不登录也能看 */
async function readShare(link, passcode) {
  const share = quark.parseShare(link, passcode);
  const jar = { cookie: (await readAccount()).cookie };
  const { stoken, title } = await quark.openShare(share, jar).catch((e) => {
    if (e.kind !== 'login') throw e;
    jar.cookie = '';
    return quark.openShare(share, jar);
  });
  const videos = await quark.listVideos(share, stoken, jar);
  if (!videos.length) throw new QuarkError('这个分享里没有找到视频');
  return { share, name: guessName(title) || guessName(videos[0].name), episodes: toEpisodes(videos) };
}

/** 更新选集：还是同一个文件的保留原来的编号和转存记录，别人的观看进度才对得上 */
async function saveEpisodes(conn, vodId, episodes) {
  const [old] = await conn.query('SELECT id, share_fid FROM own_episodes WHERE vod_id = ?', [vodId]);
  const ids = new Map(old.map((e) => [e.share_fid, e.id]));
  for (const [sort, e] of episodes.entries()) {
    const id = ids.get(e.fid);
    ids.delete(e.fid);
    if (id) await conn.query('UPDATE own_episodes SET sort = ?, title = ?, dir_fid = ?, file_name = ?, size = ? WHERE id = ?', [sort, e.title, e.dir, e.name, e.size, id]);
    else await conn.query('INSERT INTO own_episodes (vod_id, sort, title, share_fid, dir_fid, file_name, size) VALUES (?, ?, ?, ?, ?, ?, ?)', [vodId, sort, e.title, e.fid, e.dir, e.name, e.size]);
  }
  if (ids.size) await conn.query('DELETE FROM own_episodes WHERE id IN (?)', [[...ids.values()]]);
}

async function transaction(work) {
  const conn = await db.promise().getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    forgetShelf();
    return result;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

/** 新增（不带 id）或修改一部；填了 link 才重新读分享。返回 { id, episodes } */
async function saveVod(id, input) {
  const fields = {};
  for (const [name, max] of Object.entries(FIELDS)) {
    if (input[name] !== undefined) fields[name] = String(input[name] || '').trim().slice(0, max);
  }
  if (fields.pic && !/^https?:\/\//i.test(fields.pic) && !COVER_URL.test(fields.pic)) throw new QuarkError('封面要填 http 开头的图片地址');
  if (/^https?:\/\/[^/]*\bdoubanio\.com\//i.test(fields.pic || '')) throw new QuarkError('豆瓣的图片外链在别的网站上显示不出来，请用「搜豆瓣封面和资料」，会自动存一份到自己网站');
  if (input.online !== undefined) fields.online = input.online ? 1 : 0;

  let found = null;
  if (!id || input.link) {
    found = await readShare(input.link, input.passcode);
    Object.assign(fields, { share_id: found.share.id, passcode: found.share.passcode, dir_fid: found.share.dir });
    fields.name = fields.name || found.name;
  }
  if (fields.name === '') throw new QuarkError('片名不能为空');
  return transaction(async (conn) => {
    let vodId = id;
    if (id) {
      const [done] = await conn.query('UPDATE own_vods SET ?, updated_at = updated_at WHERE id = ?', [fields, id]);
      if (!done.affectedRows) throw new QuarkError('没有这部影片');
    } else {
      const [done] = await conn.query('INSERT INTO own_vods SET ?', [fields]);
      vodId = done.insertId;
    }
    if (found) await saveEpisodes(conn, vodId, found.episodes);
    return { id: vodId, episodes: found ? found.episodes.length : undefined };
  });
}

/** 重新读分享，追更时用。返回新增了几集 */
async function refreshVod(id) {
  const [[row]] = await query('SELECT share_id, passcode, dir_fid, (SELECT COUNT(*) FROM own_episodes WHERE vod_id = own_vods.id) AS episodes FROM own_vods WHERE id = ?', [id]);
  if (!row) throw new QuarkError('没有这部影片');
  const link = linkOf(row);
  const { episodes } = await readShare(link, row.passcode);
  const added = episodes.length - row.episodes;
  await transaction(async (conn) => {
    await saveEpisodes(conn, id, episodes);
    if (added > 0) await conn.query('UPDATE own_vods SET updated_at = NOW() WHERE id = ?', [id]); // 有更新的排到前面
  });
  return { episodes: episodes.length, added };
}

// ---------- 上传的封面 ----------

const COVER_URL = /^\/api\/own\/cover\/([0-9a-f]{32})$/;
const COVER_MAX = 600 * 1024;
/** 按文件开头认格式，不信浏览器报的类型 */
const IMAGE_TYPES = [
  ['image/jpeg', /^\xff\xd8\xff/],
  ['image/png', /^\x89PNG\r\n\x1a\n/],
  ['image/webp', /^RIFF[\s\S]{4}WEBP/]
];

/** 存一张封面，返回图片地址。存在数据库里，更新程序、换服务器都不会丢 */
async function saveCover(data) {
  const head = data.toString('latin1', 0, 16);
  const [type] = IMAGE_TYPES.find(([, mark]) => mark.test(head)) || [];
  if (!type) throw new QuarkError('这不是图片，请选 JPG、PNG 或 WebP');
  if (data.length > COVER_MAX) throw new QuarkError('图片太大，请换一张');
  const id = crypto.createHash('sha256').update(data).digest('hex').slice(0, 32);
  await query('INSERT IGNORE INTO own_covers (id, type, data) VALUES (?, ?, ?)', [id, type, data]);
  return `/api/own/cover/${id}`;
}

async function readCover(id) {
  const [[row]] = await query('SELECT type, data FROM own_covers WHERE id = ?', [id]);
  return row || null;
}

/** 删掉没有影片在用的封面；刚上传、还没保存的留着 */
async function cleanCovers() {
  await query(
    "DELETE FROM own_covers WHERE created_at < NOW() - INTERVAL 1 DAY AND NOT EXISTS (SELECT 1 FROM own_vods v WHERE v.pic = CONCAT('/api/own/cover/', own_covers.id))"
  );
}

const linkOf = (row) => `https://pan.quark.cn/s/${row.share_id}` + (row.dir_fid && row.dir_fid !== '0' ? `#/list/share/${row.dir_fid}` : '');

const removeVod = (id) =>
  transaction(async (conn) => {
    await conn.query('DELETE FROM own_episodes WHERE vod_id = ?', [id]);
    await conn.query('DELETE FROM own_vods WHERE id = ?', [id]);
  });

/** 后台列表 */
async function listAll() {
  const [rows] = await query(
    "SELECT v.*, DATE_FORMAT(v.updated_at, '%Y/%m/%d %H:%i') AS updated, (SELECT COUNT(*) FROM own_episodes e WHERE e.vod_id = v.id) AS episodes, " +
      "(SELECT COUNT(*) FROM own_episodes e WHERE e.vod_id = v.id AND e.own_fid <> '') AS saved, " +
      "(SELECT CAST(IFNULL(SUM(e.size), 0) AS DOUBLE) FROM own_episodes e WHERE e.vod_id = v.id AND IFNULL(e.own_fid, '') = '') AS unsaved_size FROM own_vods v ORDER BY v.updated_at DESC, v.id DESC"
  );
  return rows.map(({ share_id, dir_fid, updated_at, created_at, ...row }) => ({
    ...row,
    link: linkOf({ share_id, dir_fid }),
    saving: saving.has(row.id) && !saving.get(row.id).error,
    saveError: (saving.get(row.id) || {}).error
  }));
}

// ---------- 播放 ----------

const addresses = new Map(); // 集 ID -> { url, type, headers, direct, height, at }
const running = new Map();

const sizeText = (n) => (n > 1e9 ? (n / 1024 ** 3).toFixed(1) + ' GB' : Math.ceil(n / 1024 ** 2) + ' MB');

/** 一个文件的播放地址：先要转码好的，没有就用原文件 */
async function addressOf(fid, ep, jar) {
  try {
    return { ...(await quark.transcoded(fid, jar, openKind)), fid };
  } catch (e) {
    if (e.kind !== 'notready') throw e;
    console.error(`[own] ${ep.file_name} 没有转码地址:`, e.message);
    if (PLAIN_VIDEO.test(ep.file_name)) return { ...(await quark.original(fid, jar)), fid };
    const error = new QuarkError('夸克还没转码好这一集，过几分钟再试', 'notready');
    error.detail = `文件：${ep.file_name}，${sizeText(ep.size)}。夸克的回答：${e.message}`;
    throw error;
  }
}

const storing = new Map();

/** 把一集存到自己的网盘并记下来；同一集同时只存一次 */
function store(ep, jar) {
  if (!storing.has(ep.id)) {
    const job = (async () => {
      let fid;
      try {
        fid = await quark.saveFile({ id: ep.share_id, passcode: ep.passcode }, { dir: ep.dir_fid, fid: ep.share_fid }, jar);
      } catch (e) {
        if (e.kind !== 'own') throw e;
        // 夸克不许把自己的分享转存给自己，直接用网盘里的原文件
        fid = await quark.findFile({ name: ep.file_name, size: ep.size }, jar);
      }
      // 马上记下，即使还没转码好，下次也不会再存一份
      await query('UPDATE own_episodes SET own_fid = ? WHERE id = ?', [fid, ep.id]);
      return fid;
    })().finally(() => storing.delete(ep.id));
    storing.set(ep.id, job);
  }
  return storing.get(ep.id);
}

/** timed(步骤名, 做什么) 记下每一步用了多久 */
async function findAddress(ep, jar, timed) {
  if (ep.own_fid) {
    try {
      return await timed('取地址', () => addressOf(ep.own_fid, ep, jar));
    } catch (e) {
      // 网盘里那份被删了就重新转存，其他问题重存也没用
      if (e.kind === 'login' || e.kind === 'network' || (e.kind !== 'gone' && (await quark.exists(ep.own_fid, jar)))) throw e;
    }
  }
  const fid = await timed('转存', () => store(ep, jar));
  return timed('取地址', () => addressOf(fid, ep, jar));
}

const DAY = 24 * 3600 * 1000;

/** 试取开头几个字节 → { status, ok, type, cors }；连不上时为 null */
async function peek({ url, headers, m3u8: list }, origin) {
  const response = await quickRequest(url, {
    timeout: 6000,
    reuse: true,
    responseType: 'stream',
    // 和浏览器一样：页面里的程序取 m3u8 会带上本站网址，播放器自己取 mp4 不带
    headers: { Range: 'bytes=0-15', ...(list ? { Origin: origin } : {}), ...(headers || { 'User-Agent': quark.BROWSER_UA }) }
  }).catch((e) => e.response);
  if (!response) return null;
  const head = await new Promise((resolve) => {
    response.data.once('data', (chunk) => resolve(chunk.toString('latin1')));
    response.data.once('end', () => resolve(''));
    response.data.once('error', () => resolve(''));
    setTimeout(resolve, 3000, '').unref();
  });
  response.data.destroy();
  const m3u8 = head.startsWith('#EXTM3U') || /mpegurl/i.test(response.headers['content-type'] || '');
  const allowed = response.headers['access-control-allow-origin'];
  return { status: response.status, ok: response.status < 300, type: m3u8 ? 'm3u8' : 'mp4', cors: allowed === '*' || allowed === origin };
}

/** 浏览器不带登录信息能不能自己打开。m3u8 由页面里的程序去取，还要对方允许跨站；mp4 没有这个限制 */
const canOpen = (seen) => !!seen && seen.ok && (seen.type === 'mp4' || seen.cors);

const verdicts = new Map(); // 哪种地址 -> { until, type, direct }

/** 同一域名、同一格式的地址情况都一样，试过一个，别的就不用再试。万一猜错，播放页会改走转发 */
function sortOf({ url, m3u8 }, origin) {
  const { hostname, pathname } = new URL(url);
  return [hostname, (/\.\w{2,5}$/.exec(pathname) || [''])[0], !!m3u8, origin].join('|');
}

/**
 * 试一下地址是什么格式（type）、浏览器能不能自己打开（direct）。
 * 只有亲眼见到不带登录信息也能打开，才让用户直接连；夸克多半要登录才给，没回应时不能当它能开。
 * 不能直接连的马上交给转发，不让用户等；带登录信息能不能开在后面接着试，sure 时等它试完再回答
 */
async function tryOut(address, jar, origin, { sure, learn }) {
  const free = await Promise.race([peek(address, origin), sleep(4000)]);
  if (canOpen(free)) return { until: Date.now() + DAY, type: free.type, direct: true };
  const guess = { until: Date.now() + 60 * 1000, type: address.m3u8 ? 'm3u8' : 'mp4', direct: false };
  const answer = peek({ ...address, headers: quark.loginHeaders(jar) }, origin).then((seen) => {
    if (!seen || seen.status >= 500) return guess; // 这会儿连不上，过一分钟再试
    if (!seen.ok) throw new QuarkError(`夸克不让打开这个播放地址（${seen.status}），请稍后再试`);
    return { until: Date.now() + (free ? DAY : DAY / 48), type: seen.type, direct: false };
  });
  if (sure) return answer;
  answer.then(learn, () => {});
  return guess;
}

/** fresh：不用以前试过的结果 */
async function inspect(address, jar, origin, fresh) {
  const at = Date.now();
  // 原文件一定要登录才能下载，不用试
  if (address.headers) return { ...address, origin, at, type: 'mp4', direct: false, checked: true };
  const sort = sortOf(address, origin);
  let verdict = verdicts.get(sort);
  const known = !fresh && !!verdict && verdict.until > at;
  if (!known) {
    const learn = (result) => {
      if (verdicts.size >= 100) verdicts.clear();
      verdicts.set(sort, result);
    };
    verdict = await tryOut(address, jar, origin, { sure: fresh, learn });
    learn(verdict);
  }
  const { type, direct } = verdict;
  return { ...address, ...(direct ? {} : { headers: quark.loginHeaders(jar) }), origin, at, type, direct, checked: !known };
}

let openKind = null; // 试出来浏览器能直接打开的那一种地址 { way, m3u8, host }
let lookedAt = 0;

/** 夸克给的所有地址里，有没有哪一种不用登录就能打开。有就记住，以后优先用，不占服务器带宽 */
async function findOpen(ep, origin) {
  return withAccount(async (jar) => {
    const lists = await Promise.all([0, 1].map((way) => quark.playList(ep.own_fid, jar, way).catch(() => [])));
    const tried = await Promise.all(
      lists.flat().slice(0, 12).map(async (v) => ({ v, seen: await peek(v, origin) }))
    );
    const open = tried.find(({ v, seen }) => v.common && v.height >= 720 && canOpen(seen));
    openKind = open ? { way: open.v.way, m3u8: open.v.m3u8, host: new URL(open.v.url).hostname } : null;
    return tried.map(({ v, seen }) => ({ name: [v.name, v.m3u8 ? 'm3u8' : 'mp4'].join(' ').trim(), status: seen ? seen.status : 0, open: canOpen(seen) }));
  });
}

/** 每天自己找一次，等一会儿再找，不和刚点开的人抢网速 */
function lookLater(ep, { fid, origin }) {
  if (Date.now() - lookedAt < DAY) return;
  lookedAt = Date.now();
  setTimeout(() => {
    findOpen({ ...ep, own_fid: fid }, origin)
      .then(() => openKind && addresses.clear())
      .catch(() => {});
  }, 20000).unref();
}

/** 取一集的播放地址；同时来的请求共用一次 */
function getAddress(ep, { fresh = false, origin = '' } = {}) {
  const hit = addresses.get(ep.id);
  const age = hit ? Date.now() - hit.at : Infinity;
  // 刚取到、也试过的不重复取，免得一个坏地址让每个人都去问一遍夸克
  if (fresh ? age < 10 * 1000 && hit.checked : age < ADDRESS_KEEP) return Promise.resolve(hit);
  if (!running.has(ep.id)) {
    const steps = [];
    const timed = async (name, work) => {
      const start = Date.now();
      const result = await work();
      steps.push(`${name} ${((Date.now() - start) / 1000).toFixed(1)} 秒`);
      return result;
    };
    const job = withAccount(async (jar) => {
      const found = await findAddress(ep, jar, timed);
      const address = await timed('试开', () => inspect(found, jar, origin, fresh));
      return address;
    })
      .then((address) => {
        address.steps = steps.join('，');
        console.log(`[own] ${ep.file_name} 取到播放地址：${address.steps}`);
        if (addresses.size >= 500) addresses.delete(addresses.keys().next().value);
        addresses.set(ep.id, address);
        if (!address.direct) lookLater(ep, address);
        return address;
      })
      .finally(() => running.delete(ep.id));
    running.set(ep.id, job);
  }
  return running.get(ep.id);
}

// ---------- 提前转存 ----------

const saving = new Map(); // 影片 ID -> { error }，正在转存的没有 error

/** 在后台把一部片还没转存的都存到网盘，用户第一次点开就不用等转存。一集一集来，免得夸克觉得异常 */
async function saveAhead(vodId) {
  if (saving.has(vodId) && !saving.get(vodId).error) return;
  saving.set(vodId, {}); // 先占住，连点两下也只存一遍
  const [episodes] = await query(
    "SELECT e.*, v.share_id, v.passcode FROM own_episodes e JOIN own_vods v ON v.id = e.vod_id WHERE e.vod_id = ? AND IFNULL(e.own_fid, '') = '' ORDER BY e.sort",
    [vodId]
  ).catch((e) => {
    saving.delete(vodId);
    throw e;
  });
  (async () => {
    let gone = 0;
    for (const { id } of episodes) {
      const ep = await findEpisode(id, true); // 中途可能被删了，或者有人点开已经存了
      if (!ep || ep.own_fid) continue;
      await withAccount(async (jar) => {
        const fid = await store(ep, jar).catch((e) => {
          if (e.kind !== 'gone') throw e;
          gone++; // 分享里删掉的跳过，不耽误后面的
        });
        if (!fid) return;
        // 顺便问一次播放地址：夸克要是被问到才开始转码，也能早点开始
        await quark.transcoded(fid, jar).catch((e) => {
          if (e.kind === 'login') throw e;
        });
      });
      await sleep(1000);
    }
    if (gone) saving.set(vodId, { error: `有 ${gone} 集分享里已经没有了` });
    else saving.delete(vodId);
  })().catch((e) => {
    console.error('[own] 提前转存中断:', e.message);
    saving.set(vodId, { error: e.name === 'QuarkError' ? e.message : '转存中断，请看后端日志' });
  });
}

/** offline：下架的也算 */
async function findEpisode(id, offline = false) {
  const [[ep]] = await query(
    `SELECT e.*, v.share_id, v.passcode FROM own_episodes e JOIN own_vods v ON v.id = e.vod_id WHERE e.id = ? ${offline ? '' : 'AND v.online = 1'}`,
    [id]
  );
  return ep || null;
}

const idOf = (link) => Number((/^own:(\d+)$/.exec(String(link || '')) || [])[1]) || 0;

// ---------- 启动 ----------

async function startOwn() {
  try {
    await createTables({
      quark_account: 'id tinyint NOT NULL PRIMARY KEY, cookie text, nickname varchar(100), expired tinyint NOT NULL DEFAULT 0, settings text',
      own_vods:
        'id int NOT NULL AUTO_INCREMENT PRIMARY KEY, name varchar(200) NOT NULL, pic varchar(1000), type_name varchar(50), year varchar(10), area varchar(50), remarks varchar(50), ' +
        "actor varchar(1000), director varchar(300), content text, share_id varchar(64) NOT NULL, passcode varchar(16) NOT NULL DEFAULT '', dir_fid varchar(64) NOT NULL DEFAULT '0', " +
        'online tinyint NOT NULL DEFAULT 1, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP',
      own_episodes:
        'id int NOT NULL AUTO_INCREMENT PRIMARY KEY, vod_id int NOT NULL, sort int NOT NULL, title varchar(100) NOT NULL, share_fid varchar(64) NOT NULL, dir_fid varchar(64) NOT NULL, ' +
        'file_name varchar(500) NOT NULL, size bigint NOT NULL DEFAULT 0, own_fid varchar(64), KEY vod_id (vod_id)',
      own_covers: 'id char(32) NOT NULL PRIMARY KEY, type varchar(20) NOT NULL, data mediumblob NOT NULL, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP'
    });
    ready = true;
  } catch (e) {
    console.error('[own] 自有资源没有启用，建表失败:', e.message);
    return;
  }
  // 每小时用一下登录状态，夸克会续期；失效了后台能马上看到
  hourly('own', async () => {
    await cleanCovers();
    if ((await readAccount()).cookie) await withAccount((jar) => quark.whoAmI(jar));
  });
}

module.exports = {
  isOwn, startOwn, list, shown, getOwnVod, readAccount, saveAccount, signIn, signOut, withAccount,
  readShare, saveVod, refreshVod, removeVod, listAll, saveCover, readCover, getAddress, findOpen, saveAhead, findEpisode, idOf
};
