/**
 * 邀请码模式
 * ------------------------------------------------------------
 * web_info.vip_switch 为 yes 时：注册必须填邀请码，一码一人，用了就永久能看。
 * 以前注册、还不能看的账号，登录后补填一个码即可。
 *
 * 沿用 card_keys 表，不用改库：days = 0 是邀请码，永久有效；
 * days > 0 是改版前生成的卡密，没用过的仍可当邀请码，按原来的天数算。
 * 能不能看由 users.is_vip 决定，vip_expire_time 为空表示永久（见 utils/vip.js）。
 */
const bcrypt = require('bcryptjs');
const { db } = require('../db/index');
const { assignUid } = require('./uid');
const { isActiveVip } = require('./vip');

const USED = '这个邀请码已经被用过了';

/** 要直接告诉用户的错误 */
class InviteError extends Error {}

const fail = (res, message) => res.json({ success: false, message });

async function isInviteOnly() {
  const [rows] = await db.promise().query('SELECT vip_switch FROM web_info WHERE id = 1');
  return !!rows[0] && rows[0].vip_switch === 'yes';
}

/** 查一个还没用过的码。必须是字符串：传对象会被 mysql2 拼成恒真条件 */
async function findUnused(code) {
  if (typeof code !== 'string' || !code.trim()) throw new InviteError('请填写邀请码');
  const [rows] = await db
    .promise()
    .query('SELECT id, days, status FROM card_keys WHERE card_key = ?', [code.trim()]);
  if (!rows.length) throw new InviteError('邀请码不正确');
  if (Number(rows[0].status) !== 0) throw new InviteError(USED);
  return rows[0];
}

/** 占用这个码。带 status = 0 条件，同一个码同时提交时只有一个人成功 */
async function claim(conn, card, userId) {
  const [result] = await conn.query(
    'UPDATE card_keys SET status = 1, used_by = ?, used_at = NOW() WHERE id = ? AND status = 0',
    [userId, card.id]
  );
  if (!result.affectedRows) throw new InviteError(USED);
}

/** 用码之后能看到什么时候，null 表示永久；旧卡密在剩余时间上累加 */
function expiryOf(card, current) {
  const days = Number(card.days);
  if (!days) return null;
  const until = current && new Date(current) > new Date() ? new Date(current) : new Date();
  until.setDate(until.getDate() + days);
  return until;
}

/** 全部成功或全部撤销 */
async function transaction(work) {
  const conn = await db.promise().getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

function checkAccount({ username, password, nickname }) {
  if (typeof username !== 'string' || typeof password !== 'string' || (nickname != null && typeof nickname !== 'string')) {
    return '参数格式不正确';
  }
  if (username.length < 3 || username.length > 20) return '用户名长度必须在3-20个字符之间';
  if (!/^[a-zA-Z0-9_]+$/.test(username)) return '用户名只能包含字母、数字和下划线';
  if (password.length < 6) return '密码长度不能少于6位';
  if (nickname && nickname.length > 20) return '昵称长度不能超过20个字符';
  return '';
}

/** POST /auth/register { username, password, nickname, invite_code } */
async function register(req, res) {
  const body = req.body || {};
  try {
    const problem = checkAccount(body);
    if (problem) return fail(res, problem);

    const card = (await isInviteOnly()) ? await findUnused(body.invite_code) : null;
    const [same] = await db.promise().query('SELECT id FROM users WHERE username = ?', [body.username]);
    if (same.length) return fail(res, '用户名已存在');

    const hash = await bcrypt.hash(body.password, 12);
    await transaction(async (conn) => {
      const [created] = await conn.query(
        'INSERT INTO users (username, password, nickname, is_vip, vip_expire_time, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
        [body.username, hash, body.nickname || body.username, card ? 1 : 0, card ? expiryOf(card) : null]
      );
      await assignUid(conn, created.insertId);
      if (card) await claim(conn, card, created.insertId);
    });
    res.json({ success: true, message: '注册成功' });
  } catch (e) {
    if (e instanceof InviteError) return fail(res, e.message);
    if (e.code === 'ER_DUP_ENTRY') return fail(res, '用户名已存在');
    console.error('[invite] 注册失败:', e.message);
    res.status(500).json({ success: false, message: '注册失败，请稍后重试' });
  }
}

/** POST /auth/redeem { card_key }：已有账号补填邀请码 */
async function redeem(req, res) {
  try {
    const card = await findUnused((req.body || {}).card_key);
    const expire = await transaction(async (conn) => {
      const [rows] = await conn.query('SELECT is_vip, vip_expire_time FROM users WHERE id = ? FOR UPDATE', [req.user.id]);
      const user = rows[0];
      if (!user) throw new InviteError('用户不存在');
      const active = isActiveVip(user);
      if (active && !user.vip_expire_time) throw new InviteError('你的账号已经能看全部影片，不用再填了');
      const until = expiryOf(card, active ? user.vip_expire_time : null);
      await conn.query('UPDATE users SET is_vip = 1, vip_expire_time = ? WHERE id = ?', [until, req.user.id]);
      await claim(conn, card, req.user.id);
      return until;
    });
    res.json({ success: true, message: '邀请码已生效，全部影片都能看了', vip_expire_time: expire });
  } catch (e) {
    if (e instanceof InviteError) return fail(res, e.message);
    console.error('[invite] 使用邀请码失败:', e.message);
    res.status(500).json({ success: false, message: '操作失败，请稍后重试' });
  }
}

/** POST /auth/invite-check { code }：点开邀请链接时，先看这个码还能不能用 */
async function check(req, res) {
  try {
    await findUnused((req.body || {}).code);
    res.json({ success: true });
  } catch (e) {
    if (e instanceof InviteError) return fail(res, e.message);
    console.error('[invite] 检查邀请码失败:', e.message);
    res.status(500).json({ success: false, message: '操作失败，请稍后重试' });
  }
}

module.exports = { register, redeem, check };
