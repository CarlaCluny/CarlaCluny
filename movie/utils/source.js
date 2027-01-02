/**
 * 采集源读取：缓存 + 抢先重试
 * ------------------------------------------------------------
 * 采集源常在别的机房，线路丢包时一次请求可能十几秒没有回应。为了不让用户干等：
 *   1. 列表、搜索、详情都缓存；过了保鲜期先给旧的，同时在后台更新
 *   2. 3 秒还没开始收到数据就再发一次，谁先回来用谁
 *   3. 列表里本来就带完整影片资料，顺手存成详情，点进去不用再等
 *   4. 用户最多等 25 秒；超过后请求继续在后台跑完并存下来，再点一次就有
 *   5. 首页各分类定时预热
 */
const { setTimeout: sleep } = require('timers/promises');
const { safeRequest } = require('./urlGuard');
const { parseHome } = require('./siteInfo');

const API_QUERY = process.env.API_QUERY || '?ac=detail';
const FRESH = 10 * 60 * 1000; // 保鲜期内直接用
const SOFT = 2 * 60 * 60 * 1000; // 这之内先给旧的，后台更新
const KEEP = 24 * 60 * 60 * 1000; // 再旧就等新的，取不到时仍用旧的兜底
const MAX_WAIT = 25 * 1000;
const MAX_CACHE_BYTES = 60 * 1024 * 1024;
const WARM_EVERY = 20 * 60 * 1000;

const cache = new Map(); // key -> { text, at }，按最近使用排序
const jobs = new Map(); // key -> 进行中的请求，相同请求只发一次
let cacheBytes = 0;

function drop(key) {
  const hit = cache.get(key);
  if (!hit) return;
  cacheBytes -= hit.text.length * 2;
  cache.delete(key);
}

function save(key, value, at = Date.now()) {
  const text = JSON.stringify(value);
  drop(key);
  if (text.length * 2 > MAX_CACHE_BYTES / 10) return;
  cache.set(key, { text, at });
  cacheBytes += text.length * 2; // 中文字符串每字 2 字节
  for (const old of cache.keys()) {
    if (cacheBytes <= MAX_CACHE_BYTES) break;
    drop(old);
  }
}

function touch(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > KEEP) {
    drop(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

async function race(url) {
  const ctl = new AbortController();
  let receiving = false;
  const attempt = async (delay) => {
    if (delay) {
      await sleep(delay, null, { signal: ctl.signal });
      if (receiving) throw new Error('已经在接收数据，不再重发');
    }
    return safeRequest(url, {
      timeout: 15000,
      responseType: 'text',
      reuse: true,
      signal: ctl.signal,
      onDownloadProgress: () => {
        receiving = true;
      },
    });
  };
  const tries = [0, 3000, 7000].map(attempt);
  try {
    return await Promise.any(tries);
  } catch (e) {
    throw (e.errors && e.errors[0]) || e;
  } finally {
    ctl.abort();
  }
}

async function download(url) {
  let response;
  try {
    response = await race(url);
  } catch (e) {
    if (e && e.name === 'SafeUrlError') throw e;
    response = await race(url);
  }
  try {
    return JSON.parse(String(response.data).replace(/^\uFEFF/, ''));
  } catch (e) {
    throw new Error('采集源返回的不是 JSON');
  }
}

/** 相同的请求合并；load 返回要缓存的值，返回 null 表示没有数据，不缓存 */
function refresh(key, load) {
  if (jobs.has(key)) return jobs.get(key);
  const job = load()
    .then((value) => {
      if (value.cacheable) save(key, value);
      return value;
    })
    .finally(() => jobs.delete(key));
  job.catch(() => {});
  jobs.set(key, job);
  return job;
}

async function waitFor(job, ms) {
  const ctl = new AbortController();
  const timer = sleep(ms, null, { signal: ctl.signal }).then(() => {
    throw Object.assign(new Error('采集源响应太慢'), { code: 'ETIMEDOUT' });
  });
  timer.catch(() => {});
  try {
    return await Promise.race([job, timer]);
  } finally {
    ctl.abort();
  }
}

async function read(key, load) {
  const hit = touch(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (age < FRESH) return JSON.parse(hit.text);

  const job = refresh(key, load);
  if (age < SOFT) return JSON.parse(hit.text);
  try {
    return await waitFor(job, hit ? 4000 : MAX_WAIT);
  } catch (e) {
    if (hit) return JSON.parse(hit.text);
    throw e;
  }
}

const vodKey = (base, id) => `vod|${base}|${id}`;
const isPlayField = (k) => /^vod_(play_url|down_url|play_server|down_server)$/.test(k);

/** 读一页列表或搜索结果 → { list, total, pagecount, msg }，影片不带播放地址 */
function getList(base, url) {
  return read('list|' + url, async () => {
    const data = (await download(url)) || {};
    const rows = Array.isArray(data.list) ? data.list : [];
    const now = Date.now();
    const list = rows.map((vod) => {
      const id = vod.vod_id !== undefined ? vod.vod_id : vod.id;
      if (id !== undefined && vod.vod_play_url) save(vodKey(base, id), { vod, cacheable: true }, now);
      return Object.fromEntries(Object.entries(vod).filter(([k]) => !isPlayField(k)));
    });
    return { list, total: data.total, pagecount: data.pagecount, msg: data.msg, cacheable: list.length > 0 };
  });
}

/** 只看缓存里有没有这一页，不发请求；没有或太旧返回 null */
function peekList(url) {
  const hit = touch('list|' + url);
  return hit && Date.now() - hit.at < SOFT ? JSON.parse(hit.text) : null;
}

/** 读一部影片的完整资料 → { vod, msg }，没有时 vod 为 null */
function getVod(base, id) {
  return read(vodKey(base, id), async () => {
    const data = (await download(String(base) + API_QUERY + '&ids=' + encodeURIComponent(id))) || {};
    const vod = (Array.isArray(data.list) && data.list[0]) || null;
    return { vod, msg: data.msg, cacheable: !!vod };
  });
}

function searchUrl(api, keyword, page) {
  return `${api}${API_QUERY}&wd=${encodeURIComponent(keyword || '')}&pg=${encodeURIComponent(page)}`;
}

/** 按编号取几部影片 */
const idsUrl = (api, ids) => `${api}${API_QUERY}&ids=${ids.join(',')}`;

function hotUrl(api, type, page) {
  const sep = api.includes('?') ? '&' : '?';
  return `${api}${sep}ac=detail&t=${encodeURIComponent(type === undefined ? '' : type)}&pg=${encodeURIComponent(page)}`;
}

/** 启动后和之后每 20 分钟，把首页各分类和「全部」的第一页备好 */
function startWarm(db) {
  const run = async () => {
    try {
      const [rows] = await db.promise().query('SELECT hot_db FROM web_info WHERE id = 1');
      const { api, types } = parseHome(rows[0] && rows[0].hot_db);
      if (!api) return;
      // 空的是「全部」，片库页默认打开它
      for (const type of [...types.slice(0, 12), '']) await getList(api, hotUrl(api, type, 1)).catch(() => {});
    } catch (e) {
      console.error('[source] 首页预热失败:', e.message);
    }
  };
  setTimeout(run, 1000).unref();
  setInterval(run, WARM_EVERY).unref();
}

module.exports = { getList, getVod, peekList, hotUrl, searchUrl, idsUrl, startWarm };
