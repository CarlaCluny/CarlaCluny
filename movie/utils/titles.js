/**
 * 片名目录：让采集源的搜索也能模糊匹配
 * ------------------------------------------------------------
 * 采集源只认片名里连着的几个字，多个空格、写成「2」、错一个字都搜不到。
 * 所以把每个采集源的全部片名（只有编号和片名）收一份存在自己数据库里，搜索时在这里面找，
 * 找到后再按编号向采集源要封面和资料。
 *   1. 第一次要把所有片名过一遍，在后台慢慢收，中途重启会接着收；没收完时照旧也问采集源
 *   2. 之后每 10 分钟只看有变动的，新片很快就能搜到
 *   3. 每 30 天重新收一遍，清掉采集源已经删除的
 */
const crypto = require('crypto');
const { setTimeout: sleep } = require('timers/promises');
const { db } = require('../db/index');
const { createTables } = require('./schema');
const { safeRequest } = require('./urlGuard');
const { getList, searchUrl, idsUrl } = require('./source');
const { toEntry, rank } = require('./match');

const PAGE_SIZE = 20; // 搜索结果一页几部
const ASK_SIZE = 100; // 收片名时一次要几个
const LANES = 2;
const EVERY = 10 * 60 * 1000;
const RENEW_DAYS = 30;
const MAX_NEW_PAGES = 200; // 变动比这还多就整个重收
const FOUND_KEEP = 5 * 60 * 1000;

const query = async (sql, params) => (await db.promise().query(sql, params))[0];

const sources = new Map(); // 接口地址 -> { id, api, crawl, next_page, newest, done, entries }

// ---------- 收片名 ----------

async function fetchPage(api, page) {
  const url = `${api}${api.includes('?') ? '&' : '?'}ac=list&pagesize=${ASK_SIZE}&pg=${page}`;
  for (let left = 3; ; left--) {
    try {
      const { data: text } = await safeRequest(url, { timeout: 20000, responseType: 'text', reuse: true });
      const data = JSON.parse(String(text).replace(/^\uFEFF/, ''));
      const last = Number(data.pagecount) || 0;
      const list = Array.isArray(data.list) ? data.list : [];
      // 中间的页不该是空的，多半是采集源临时出错，不能当成已经收完
      if (!list.length && (!last || page <= last)) throw new Error(data.msg || '没有返回片名');
      return {
        last,
        rows: list
          .map((v) => ({ id: Number(v.vod_id !== undefined ? v.vod_id : v.id), name: String(v.vod_name || v.name || '').trim().slice(0, 255), time: String(v.vod_time || '').slice(0, 19) }))
          .filter((v) => Number.isSafeInteger(v.id) && v.id > 0 && v.name)
      };
    } catch (e) {
      if (e.name === 'SafeUrlError' || !left) throw e;
      await sleep(5000);
    }
  }
}

async function keep(source, rows) {
  if (!rows.length) return;
  await query('INSERT INTO source_titles (source, vod_id, name, time, crawl) VALUES ? ON DUPLICATE KEY UPDATE name = VALUES(name), time = VALUES(time), crawl = VALUES(crawl)', [
    rows.map((v) => [source.id, v.id, v.name, v.time, source.crawl])
  ]);
  for (const v of rows) source.entries.set(v.id, toEntry(v.id, v.name, v.time));
  found.clear();
}

const saveState = (source) =>
  query('UPDATE title_sources SET crawl = ?, next_page = ?, newest = ?, done_at = IF(?, COALESCE(done_at, NOW()), NULL) WHERE id = ?', [
    source.crawl, source.next_page, source.newest, source.done, source.id
  ]);

const newestOf = (rows) => rows.reduce((t, v) => (v.time > t ? v.time : t), '');

/** 从头到尾收一遍，从上次停下的那一页接着来 */
async function collect(source) {
  console.log(`[titles] 开始收片名，从第 ${source.next_page} 页起：${new URL(source.api).host}`);
  for (;;) {
    const pages = await Promise.all(Array.from({ length: LANES }, (_, i) => fetchPage(source.api, source.next_page + i).catch((e) => e)));
    for (const page of pages) {
      if (page instanceof Error) throw page; // 前面几页已经存好，下次从这里接着收
      if (source.next_page === 1) source.newest = newestOf(page.rows); // 收的过程中变动的，收完后从这个时间开始补
      await keep(source, page.rows);
      source.next_page++;
      if (source.next_page > page.last) return finish(source);
    }
    await saveState(source);
    await sleep(500);
  }
}

async function finish(source) {
  const gone = await query('SELECT vod_id FROM source_titles WHERE source = ? AND crawl <> ?', [source.id, source.crawl]);
  for (const { vod_id } of gone) source.entries.delete(Number(vod_id));
  if (gone.length) await query('DELETE FROM source_titles WHERE source = ? AND crawl <> ?', [source.id, source.crawl]);
  source.done = true;
  source.next_page = 1;
  await saveState(source);
  console.log(`[titles] 片名收完了，共 ${source.entries.size} 部`);
}

/** 只看上次之后有变动的；采集源按更新时间从新到旧排 */
async function catchUp(source) {
  let newest = source.newest;
  for (let page = 1; page <= MAX_NEW_PAGES; page++) {
    const { rows, last } = await fetchPage(source.api, page);
    await keep(source, rows);
    const top = newestOf(rows);
    if (top > newest) newest = top;
    if (page >= last || rows.some((v) => !v.time || v.time < source.newest)) {
      source.newest = newest;
      return saveState(source);
    }
    await sleep(300);
  }
  return restart(source);
}

/** 重新收一遍；期间照旧用已有的片名 */
async function restart(source) {
  source.crawl++;
  source.next_page = 1;
  source.done = false;
  await saveState(source);
  return collect(source);
}

// ---------- 启动 ----------

async function open(api) {
  const key = crypto.createHash('md5').update(api).digest('hex');
  await query('INSERT IGNORE INTO title_sources (api_key, api) VALUES (?, ?)', [key, api]);
  const [row] = await query('SELECT id, crawl, next_page, newest, done_at FROM title_sources WHERE api_key = ?', [key]);
  const source = { id: row.id, api, crawl: row.crawl, next_page: row.next_page, newest: row.newest, done: !!row.done_at, entries: new Map() };
  // 分批读，不让网站停顿
  for (let from = 0; ; ) {
    const rows = await query('SELECT vod_id, name, time FROM source_titles WHERE source = ? AND vod_id > ? ORDER BY vod_id LIMIT 2000', [source.id, from]);
    for (const v of rows) source.entries.set(Number(v.vod_id), toEntry(Number(v.vod_id), v.name, v.time));
    if (rows.length < 2000) break;
    from = Number(rows[rows.length - 1].vod_id);
    await sleep(5);
  }
  sources.set(api, source);
  return source;
}

/** 后台「影视设置」里填的采集源 */
async function wanted() {
  const [info] = await query('SELECT search_api, hot_db FROM web_info WHERE id = 1');
  if (!info) return [];
  const list = String(info.search_api || '').split('\n').map((line) => (line.split(',')[1] || '').trim());
  const home = String(info.hot_db || '').split('\n')[0].trim();
  return [...new Set(list.some(Boolean) ? list : [home])].filter((api) => /^https?:\/\//.test(api));
}

let running = false;
async function sync() {
  if (running) return;
  running = true;
  try {
    const apis = await wanted();
    for (const api of sources.keys()) if (!apis.includes(api)) sources.delete(api);
    for (const api of apis) if (!sources.has(api)) await open(api);
    for (const source of [...sources.values()]) {
      try {
        const [{ old }] = await query(`SELECT done_at < NOW() - INTERVAL ${RENEW_DAYS} DAY AS old FROM title_sources WHERE id = ?`, [source.id]);
        await (!source.done ? collect(source) : Number(old) ? restart(source) : catchUp(source));
      } catch (e) {
        await saveState(source).catch(() => {});
        console.error(`[titles] 片名没有收全，过一会儿接着收（已有 ${source.entries.size} 部）:`, e.message);
      }
    }
  } catch (e) {
    console.error('[titles] 片名目录没有更新:', e.message);
  } finally {
    running = false;
  }
}

/** 建不了表时搜索照旧直接问采集源 */
async function startTitles() {
  try {
    await createTables({
      title_sources:
        "id int NOT NULL AUTO_INCREMENT PRIMARY KEY, api_key char(32) NOT NULL UNIQUE KEY, api varchar(1000) NOT NULL, crawl int NOT NULL DEFAULT 1, next_page int NOT NULL DEFAULT 1, " +
        "newest varchar(19) NOT NULL DEFAULT '', done_at datetime DEFAULT NULL",
      source_titles: "source int NOT NULL, vod_id bigint NOT NULL, name varchar(255) NOT NULL, time varchar(19) NOT NULL DEFAULT '', crawl int NOT NULL DEFAULT 1, PRIMARY KEY (source, vod_id)"
    });
  } catch (e) {
    console.error('[titles] 模糊搜索没有启用，建表失败:', e.message);
    return;
  }
  sync();
  setInterval(sync, EVERY).unref();
}

// ---------- 搜索 ----------

const found = new Map(); // 接口 + 关键词 -> { at, result }，翻页和重复搜索时不用再比一遍

async function find(source, keyword) {
  const key = `${source.id}|${keyword}`;
  const hit = found.get(key);
  if (hit && Date.now() - hit.at < FOUND_KEEP) return hit.result;
  const result = await rank(keyword, [...source.entries.values()]);
  found.delete(key);
  found.set(key, { at: Date.now(), result });
  if (found.size > 200) found.delete(found.keys().next().value);
  return result;
}

/** 按编号要资料，顺序照我们排的 */
async function byIds(api, ids) {
  const { list } = await getList(api, idsUrl(api, ids));
  const rows = new Map(list.map((v) => [Number(v.vod_id !== undefined ? v.vod_id : v.id), v]));
  return ids.map((id) => rows.get(id)).filter(Boolean);
}

const give = (ms) => sleep(ms, null, { ref: false }).then(() => ({ list: [] }));

/** 搜索一页 → { list, near, more, msg }；near 表示没有对得上的，给的是相近的；more 是后面还有没有，不知道时不写 */
async function search(api, keyword, page) {
  const ask = () => getList(api, searchUrl(api, keyword, page));
  const source = sources.get(api);
  if (!source || !String(keyword || '').trim()) return ask();

  const { ids, near } = await find(source, keyword);
  const wanted = ids.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  // 片名还没收完，或者没有对得上的（可能是刚上的新片），同时也问采集源。已经有得看时不为它多等
  const enough = source.done && (!near || page > 1);
  const theirs = enough ? { list: [] } : source.done && wanted.length ? Promise.race([ask(), give(5000)]) : ask();
  const [mine, others] = await Promise.allSettled([wanted.length ? byIds(api, wanted) : [], theirs]);

  const first = others.value ? others.value.list : [];
  const list = [...new Map([...first, ...(mine.value || [])].reverse().map((v) => [String(v.vod_id !== undefined ? v.vod_id : v.id), v])).values()].reverse();
  const failed = mine.reason || others.reason;
  if (!list.length && failed) throw failed;
  if (!list.length && enough && wanted.length) return ask(); // 有的采集源不支持一次要多个编号
  return { list, near: near && !first.length, more: enough ? ids.length > page * PAGE_SIZE : undefined, msg: others.value && others.value.msg };
}

module.exports = { startTitles, search };
