/**
 * 一键配置首页分类
 * ------------------------------------------------------------
 * 在已授权的服务器上、网站目录里运行：
 *   node set-categories.js            自动挑选有内容的分类，写进首页配置
 *   node set-categories.js 4,1,2      只用指定的分类 ID，按这个顺序
 *   node set-categories.js --dry      只看结果，不修改
 *
 * 读取数据库 web_info.hot_db 第一行的采集接口，向它查询分类，再改写第二行。
 * 其他配置不动；改完刷新网页就生效，不用重启。
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const { db } = require('./db/index');
const { safeRequest } = require('./utils/urlGuard');

const MAX_HOME = 12;
// 顶栏只显示前 5 个，动漫类排在前面；成人向分类默认不上首页，需要时用 ID 指定
const ANIME = /动漫|动画|番剧|国漫|日漫|剧场版/;
const ADULT = /伦理|福利|写真|情色|两性|三级/;

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const picked = args.filter((a) => a !== '--dry').join(',').split(/[,\s，]+/).filter(Boolean);

async function get(url) {
  const { data } = await safeRequest(url, { timeout: 20000, responseType: 'text' });
  const text = String(data || '').replace(/^\uFEFF/, '').trim();
  try {
    return { text, json: JSON.parse(text) };
  } catch (e) {
    return { text, json: null };
  }
}

const cleanName = (s) =>
  String(s || '').replace(/<!\[CDATA\[|\]\]>|<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/[,|\n]/g, ' ').trim();

/** 同时认 JSON 的 class 数组和 XML 的 <ty id="1">名称</ty> */
function readClasses({ text, json }) {
  const list = json
    ? (Array.isArray(json.class) ? json.class : []).map((c) => ({ id: c.type_id, name: c.type_name }))
    : [...text.matchAll(/<ty\s+id=["']?(\d+)["']?[^>]*>([\s\S]*?)<\/ty>/g)].map((m) => ({ id: m[1], name: m[2] }));
  return list.map((c) => ({ id: String(c.id), name: cleanName(c.name) })).filter((c) => /^\d+$/.test(c.id) && c.name);
}

async function fetchClasses(join) {
  const seen = new Map();
  let lastError = null;
  for (const query of ['ac=list', 'ac=videolist']) {
    try {
      for (const c of readClasses(await get(join(query)))) seen.set(c.id, c);
    } catch (e) {
      lastError = e;
    }
    if (seen.size) return [...seen.values()];
  }
  // 源站不给分类表时，从最近更新的影片里归纳
  for (let page = 1; page <= 8; page++) {
    try {
      const { json } = await get(join('ac=detail&pg=' + page));
      const list = (json && json.list) || [];
      if (!list.length) break;
      for (const v of list) if (v.type_id && v.type_name) seen.set(String(v.type_id), { id: String(v.type_id), name: cleanName(v.type_name) });
    } catch (e) {
      lastError = e;
      break;
    }
  }
  if (!seen.size && lastError) throw lastError;
  return [...seen.values()];
}

/** 查每个分类有多少部；查不到记为 null，不当成空分类 */
async function countAll(classes, join) {
  const queue = [...classes];
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      try {
        const { json } = await get(join(`ac=detail&t=${c.id}&pg=1`));
        const list = json && Array.isArray(json.list) ? json.list : null;
        c.count = list ? (list.length ? Number(json.total) || list.length : 0) : null;
      } catch (e) {
        c.count = null;
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

function choose(classes) {
  if (picked.length) {
    const unknown = picked.filter((id) => !classes.some((c) => c.id === id));
    if (unknown.length) throw new Error('采集源里没有这些分类 ID：' + unknown.join(', '));
    return picked.map((id) => classes.find((c) => c.id === id));
  }
  const usable = classes.filter((c) => c.count && !ADULT.test(c.name));
  return [...usable.filter((c) => ANIME.test(c.name)), ...usable.filter((c) => !ANIME.test(c.name))].slice(0, MAX_HOME);
}

async function main() {
  const conn = db.promise();
  const [rows] = await conn.query('SELECT hot_db FROM web_info WHERE id = 1');
  if (!rows.length) throw new Error('数据库里没有站点配置，请先导入 9.0.0数据库.sql');
  const before = String(rows[0].hot_db || '');
  const api = before.split('\n').map((s) => s.trim()).filter(Boolean)[0];
  if (!api) throw new Error('还没有填首页采集接口（后台「影视设置」→「推荐数据配置」第 1 行）');
  const join = (query) => api + (api.includes('?') ? '&' : '?') + query;

  console.log('采集接口：' + api);
  const probe = await get(join('ac=detail&pg=1'));
  if (!probe.json || !Array.isArray(probe.json.list) || !probe.json.list.length) {
    const said = (probe.json && probe.json.msg) || cleanName(probe.text).slice(0, 120) || '空内容';
    throw new Error(`采集源没有给数据，它返回：${said}\n如果是「IP未授权」，说明绑定的不是这台服务器的出口 IP，去授权中心核对。`);
  }

  const classes = await fetchClasses(join);
  if (!classes.length) throw new Error('采集源没有返回任何分类');
  await countAll(classes, join);

  const chosen = choose(classes);
  console.log('\n采集源的全部分类（★ = 放到首页）：');
  for (const c of classes) {
    console.log(`  ${chosen.includes(c) ? '★' : ' '} ID ${c.id.padEnd(5)} ${c.name}  ${c.count === null ? '没查到数量' : c.count + ' 部'}`);
  }
  if (!chosen.length) throw new Error('没有找到有内容的分类，配置没有改动');

  const after = api + '\n' + chosen.map((c) => `${c.name},${c.id}`).join('|');
  console.log('\n首页分类：' + chosen.map((c) => c.name).join('、'));
  if (dry) return console.log('只是预览，没有修改。');
  await conn.query('UPDATE web_info SET hot_db = ? WHERE id = 1', [after]);
  console.log('已保存，刷新网页就能看到。想换分类或顺序：node set-categories.js ID,ID,ID');
  console.log('原来的配置（需要恢复时填回后台）：\n' + before);
}

main()
  .catch((e) => {
    console.error('\n没有完成：' + e.message);
    process.exitCode = 1;
  })
  .finally(() => db.end());
