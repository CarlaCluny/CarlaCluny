/**
 * 云端观看记录
 * ------------------------------------------------------------
 * 不同采集源的影片 ID 互不相干，所以一条记录用「采集源 + 影片 ID」识别，
 * 不能只看 ID，否则两个源里 ID 相同的两部片会互相覆盖。
 */
const { db } = require('../db/index');

const MAX_ITEMS = 100;
const MAX_BYTES = 60000; // user_history.history_data 是 TEXT，上限 65535 字节

const isItem = (it) => !!it && typeof it === 'object' && it.vod_id !== undefined && it.vod_id !== null && it.vod_id !== '';
/** 接口地址可能是 enc_<base64>_<salt> 形式，salt 每次不同，比较前先还原 */
function apiOf(it) {
  const m = /^enc_(.+)_[^_]*$/.exec(String(it.api || ''));
  if (!m) return String(it.api || '');
  try {
    return decodeURIComponent(Buffer.from(m[1], 'base64').toString());
  } catch (e) {
    return String(it.api);
  }
}
const keyOf = (it) => `${it.vod_id}|${apiOf(it)}`;
const timeOf = (it) => Number(it.updatedAt || it.time) || 0;

/** 去重（同一部留最新的一条）、按时间倒序、控制条数和体积 */
function normalize(items) {
  const map = new Map();
  for (const it of items) {
    if (!isItem(it)) continue;
    const old = map.get(keyOf(it));
    if (!old || timeOf(it) > timeOf(old)) map.set(keyOf(it), it);
  }
  const list = [...map.values()].sort((a, b) => timeOf(b) - timeOf(a)).slice(0, MAX_ITEMS);
  while (list.length && Buffer.byteLength(JSON.stringify(list)) > MAX_BYTES) list.pop();
  return list;
}

function parse(raw) {
  try {
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

/** 整份覆盖；还没有记录行时新建 */
async function replaceHistory(userId, items, conn = db.promise()) {
  const list = normalize(items);
  const json = JSON.stringify(list);
  await conn.execute(
    'INSERT INTO user_history (user_id, history_data, created_at, updated_at) VALUES (?, ?, NOW(), NOW()) ' +
      'ON DUPLICATE KEY UPDATE history_data = VALUES(history_data), updated_at = NOW()',
    [userId, json]
  );
  return list;
}

/** 把设备上的新记录并入云端，返回合并后的完整列表 */
async function mergeHistory(userId, incoming) {
  const conn = await db.promise().getConnection();
  try {
    await conn.beginTransaction();
    // 锁住用户行，两台设备同时上传时不会互相覆盖
    await conn.execute('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
    const [rows] = await conn.execute('SELECT history_data FROM user_history WHERE user_id = ?', [userId]);
    const stored = parse(rows[0] && rows[0].history_data);
    const list = incoming.length ? await replaceHistory(userId, [...incoming, ...stored], conn) : normalize(stored);
    await conn.commit();
    return list;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

module.exports = { mergeHistory, replaceHistory };
