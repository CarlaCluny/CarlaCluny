/**
 * 求片：用户登录后提想看的片，站长在后台看，找到了手动标记已完成
 * 每个人只看得到自己提的。
 */
const { db } = require('../db/index');
const { createTables } = require('./schema');
const { safeRequest } = require('./urlGuard');
const { uidSql } = require('./uid');

const TITLE_MAX = 60;
const NOTE_MAX = 300;
const DAILY = 10; // 每人一天最多提几部
const MINE = 100;
const PAGE_SIZE = 30;

const query = async (sql, params) => (await db.promise().query(sql, params))[0];
const date = (col) => `DATE_FORMAT(${col}, '%Y/%m/%d %H:%i')`;

const startWish = () =>
  createTables({
    film_wishes:
      `id int NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id int NOT NULL, title varchar(${TITLE_MAX}) NOT NULL, note varchar(${NOTE_MAX}) NOT NULL DEFAULT '', ` +
      'done tinyint NOT NULL DEFAULT 0, created_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP, done_at datetime DEFAULT NULL, KEY user_id (user_id), KEY done (done)'
  }).catch((e) => console.error('[wish] 求片没有启用，建表失败:', e.message));

const handle = (work) => async (req, res) => {
  try {
    const { status = 200, ...body } = await work(req);
    res.status(status).json({ success: true, ...body });
  } catch (e) {
    if (e.say) return res.json({ success: false, message: e.message });
    console.error('[wish] 操作失败:', e.message);
    res.status(500).json({
      success: false,
      message: e.code === 'ER_NO_SUCH_TABLE' ? '数据表没有建成，请给数据库账号建表（CREATE）权限，再重启网站' : '操作失败，请稍后再试'
    });
  }
};
const say = (message) => Object.assign(new Error(message), { say: true });

// ---------- 用户 ----------

const mine = handle(async (req) => ({
  data: await query(
    `SELECT id, title, note, done, ${date('created_at')} AS created, ${date('done_at')} AS finished FROM film_wishes WHERE user_id = ? ORDER BY id DESC LIMIT ${MINE}`,
    [req.user.id]
  )
}));

const add = handle(async (req) => {
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const title = text((req.body || {}).title).replace(/\s+/g, ' ');
  const note = text((req.body || {}).note);
  if (!title) throw say('请填片名');
  if (title.length > TITLE_MAX) throw say(`片名最多 ${TITLE_MAX} 个字`);
  if (note.length > NOTE_MAX) throw say(`补充说明最多 ${NOTE_MAX} 个字`);
  const [{ today, same }] = await query(
    'SELECT COALESCE(SUM(created_at > NOW() - INTERVAL 1 DAY), 0) AS today, COALESCE(SUM(done = 0 AND title = ?), 0) AS same FROM film_wishes WHERE user_id = ?',
    [title, req.user.id]
  );
  if (Number(same)) throw say('这部你已经提过了，找到后这里会显示已完成');
  if (Number(today) >= DAILY) throw say(`一天最多提 ${DAILY} 部，明天再来吧`);
  await query('INSERT INTO film_wishes (user_id, title, note) VALUES (?, ?, ?)', [req.user.id, title, note]);
  tell(req.user.username, title, note);
  return { message: '已提交' };
});

/** 后台「自定义」里填了「求片与反馈推送接口」的话，推送一条给站长；推不出去不影响用户 */
async function tell(name, title, note) {
  try {
    const [info] = await query('SELECT feedback_api FROM web_info WHERE id = 1');
    const api = String((info && info.feedback_api) || '').trim();
    if (!/^https?:\/\//.test(api)) return;
    await safeRequest(api, { method: 'POST', data: { title: `求片：${title}`, content: [`${name} 想看「${title}」`, note].filter(Boolean).join('\n\n') }, timeout: 10000 });
  } catch (e) {
    console.error('[wish] 求片没有推送出去:', e.message);
  }
}

// ---------- 后台 ----------

const list = handle(async (req) => {
  const done = req.query.done === '1' ? 1 : 0;
  const page = Math.max(1, Math.floor(Number(req.query.page)) || 1);
  const [counts] = await query('SELECT COALESCE(SUM(done = 0), 0) AS waiting, COALESCE(SUM(done = 1), 0) AS finished FROM film_wishes');
  const data = await query(
    `SELECT w.id, w.title, w.note, w.done, ${date('w.created_at')} AS created, ${date('w.done_at')} AS finished, u.username, u.nickname, u.uid ` +
      `FROM film_wishes w LEFT JOIN (SELECT id AS user_id, username, nickname, ${uidSql()} AS uid FROM users) u ON u.user_id = w.user_id ` +
      `WHERE w.done = ? ORDER BY ${done ? 'w.done_at DESC, w.id DESC' : 'w.id DESC'} LIMIT ? OFFSET ?`,
    [done, PAGE_SIZE, (page - 1) * PAGE_SIZE]
  );
  return { data, waiting: Number(counts.waiting), finished: Number(counts.finished), pageSize: PAGE_SIZE };
});

const mark = handle(async (req) => {
  const done = req.body && req.body.done ? 1 : 0;
  const { affectedRows } = await query('UPDATE film_wishes SET done = ?, done_at = IF(?, NOW(), NULL) WHERE id = ?', [done, done, req.params.id]);
  if (!affectedRows) throw say('这条求片已经不在了');
  return {};
});

const remove = handle(async (req) => {
  await query('DELETE FROM film_wishes WHERE id = ?', [req.params.id]);
  return {};
});

module.exports = { startWish, mine, add, list, mark, remove };
