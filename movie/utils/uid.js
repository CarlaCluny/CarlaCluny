/**
 * 用户 UID：随机 10 位数，看不出注册先后和用户总数
 * ------------------------------------------------------------
 * 只用来显示和搜索。观看记录、邀请码仍按 users.id 关联，登录状态不受影响。
 * 新用户注册时生成，老用户在启动后自动补上。
 */
const crypto = require('crypto');
const { db } = require('../db/index');
const { addColumns, hourly } = require('./schema');

let ready = false; // 补不上这一列时照旧显示 id

/** 给这个用户生成 UID，已经有的不变 */
async function assignUid(conn, userId) {
  if (!ready) return;
  for (let left = 5; ; left--) {
    try {
      await conn.query('UPDATE users SET uid = ? WHERE id = ? AND uid IS NULL', [crypto.randomInt(1e9, 1e10), userId]);
      return;
    } catch (e) {
      if (e.code !== 'ER_DUP_ENTRY' || !left) throw e; // 和别人重复就换一个
    }
  }
}

function startUid() {
  hourly('uid', async () => {
    await addColumns('users', { uid: "bigint DEFAULT NULL UNIQUE KEY COMMENT '对外显示的随机 10 位 UID'" });
    ready = true;
    const [rows] = await db.promise().query('SELECT id FROM users WHERE uid IS NULL');
    for (const row of rows) await assignUid(db.promise(), row.id);
  });
}

/** 查询里代表 UID 的写法 */
const uidSql = () => (ready ? 'COALESCE(uid, id)' : 'id');

module.exports = { startUid, assignUid, uidSql };
