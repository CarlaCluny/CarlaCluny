/**
 * 后台：邀请码管理与用户观看权限（全部要管理员登录）
 * 邀请码存在 card_keys 表，规则见 utils/invite.js。
 */
const express = require('express');
const crypto = require('crypto');
const { db } = require('../db/index');
const { authenticateAdmin } = require('../middleware/adminAuth');
const mailer = require('../utils/mailer');

const router = express.Router();
const query = (sql, params) => db.promise().query(sql, params);
const fail = (res, message) => res.json({ success: false, message });
const newCode = () => crypto.randomBytes(12).toString('hex').toUpperCase();

/** 统一处理异常：细节只进日志 */
const handle = (name, work) => async (req, res) => {
  try {
    await work(req, res);
  } catch (e) {
    console.error(`[invite] ${name}失败:`, e.message);
    res.status(500).json({ success: false, message: name + '失败' });
  }
};

const toInt = (value, fallback, min, max) => {
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
};
const toRemark = (value) => (typeof value === 'string' ? value.trim().slice(0, 255) : '');

router.get('/cards', authenticateAdmin, handle('获取邀请码列表', async (req, res) => {
  const page = toInt(req.query.page, 1, 1, 1e6);
  const pageSize = toInt(req.query.pageSize, 10, 1, 500);
  const status = req.query.status === '0' || req.query.status === '1' ? Number(req.query.status) : null;
  const where = status === null ? '' : ' WHERE c.status = ?';
  const args = status === null ? [] : [status];

  const [list] = await query(
    `SELECT c.*, u.username AS used_by_username FROM card_keys c LEFT JOIN users u ON c.used_by = u.id${where}
     ORDER BY c.created_at DESC, c.id DESC LIMIT ? OFFSET ?`,
    [...args, pageSize, (page - 1) * pageSize]
  );
  const [[count]] = await query('SELECT COUNT(*) AS total, COALESCE(SUM(status = 1), 0) AS used FROM card_keys');
  const all = Number(count.total);
  const used = Number(count.used);
  res.json({
    success: true,
    data: list,
    total: status === null ? all : status === 1 ? used : all - used,
    overall_total: all,
    stats: { used, unused: all - used },
    page,
    pageSize
  });
}));

// 新生成的一律永久有效（days = 0）
router.post('/cards/generate', authenticateAdmin, handle('生成邀请码', async (req, res) => {
  const { count = 1, remark } = req.body || {};
  const n = Number(count);
  if (!Number.isInteger(n) || n < 1 || n > 100) return fail(res, '生成数量必须在1-100之间');
  const cards = Array.from({ length: n }, newCode);
  await query('INSERT INTO card_keys (card_key, days, remark) VALUES ?', [cards.map((c) => [c, 0, toRemark(remark)])]);
  res.json({ success: true, message: `成功生成 ${n} 个邀请码`, cards });
}));

router.post('/cards', authenticateAdmin, handle('添加邀请码', async (req, res) => {
  const { card_key: custom, remark } = req.body || {};
  if (custom != null && typeof custom !== 'string') return fail(res, '邀请码格式不正确');
  const code = (custom || '').trim() || newCode();
  if (!/^[\w-]{6,32}$/.test(code)) return fail(res, '邀请码要 6-32 位，只能用字母、数字、- 和 _');
  try {
    await query('INSERT INTO card_keys (card_key, days, remark) VALUES (?, 0, ?)', [code, toRemark(remark)]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return fail(res, '邀请码已存在');
    throw e;
  }
  res.json({ success: true, message: '邀请码添加成功', card_key: code });
}));

// 只能改备注；用没用过由注册和填码时记录
router.put('/cards/:id', authenticateAdmin, handle('修改邀请码', async (req, res) => {
  const [result] = await query('UPDATE card_keys SET remark = ? WHERE id = ?', [toRemark((req.body || {}).remark), req.params.id]);
  if (!result.affectedRows) return fail(res, '邀请码不存在');
  res.json({ success: true, message: '邀请码更新成功' });
}));

router.delete('/cards/:id', authenticateAdmin, handle('删除邀请码', async (req, res) => {
  const [result] = await query('DELETE FROM card_keys WHERE id = ?', [req.params.id]);
  if (!result.affectedRows) return fail(res, '邀请码不存在');
  res.json({ success: true, message: '邀请码删除成功' });
}));

router.post('/cards/batch-delete', authenticateAdmin, handle('批量删除邀请码', async (req, res) => {
  const { ids } = req.body || {};
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger);
  if (!list.length) return fail(res, '请选择要删除的邀请码');
  const [result] = await query('DELETE FROM card_keys WHERE id IN (?)', [list]);
  res.json({ success: true, message: `成功删除 ${result.affectedRows} 个邀请码` });
}));

// ---------- 邮件邀请 ----------
const MAX_MAILS = 20; // 一次最多发几封，再多容易被邮箱服务商当成垃圾邮件
const isEmail = (s) => typeof s === 'string' && s.length <= 100 && /^[\w.+-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i.test(s);

const isOrigin = (s) => {
  try {
    return /^https?:/.test(s) && new URL(s).origin === s;
  } catch (e) {
    return false;
  }
};

router.get('/invite-mail', authenticateAdmin, (req, res) => {
  res.json({ success: true, sender: mailer.sender(), max: MAX_MAILS });
});

/** { emails: [...], site: 网站地址 }：每个邮箱生成一个专属邀请码并发一封邀请函 */
router.post('/invite-mail', authenticateAdmin, handle('发送邀请函', async (req, res) => {
  const { emails, site } = req.body || {};
  const list = [...new Set(Array.isArray(emails) ? emails : [])];
  if (!list.length) return fail(res, '请填写收件邮箱');
  if (list.length > MAX_MAILS) return fail(res, `一次最多发 ${MAX_MAILS} 封`);
  const wrong = list.find((e) => !isEmail(e));
  if (wrong !== undefined) return fail(res, `邮箱格式不正确：${String(wrong).slice(0, 100)}`);
  if (!isOrigin(site)) return fail(res, '网站地址不正确');
  if (!mailer.sender()) return fail(res, '还没有配置发件邮箱');

  const [[info]] = await query('SELECT web_title FROM web_info WHERE id = 1');
  const title = (info && info.web_title) || '影视站';
  let transport;
  try {
    transport = mailer.open();
    await transport.verify(); // 先登录一次，邮箱没配好就不用生成邀请码
  } catch (e) {
    console.error('[mail] 连接发件邮箱失败:', e.code, e.message);
    if (transport) transport.close();
    return fail(res, mailer.explain(e));
  }

  const results = await Promise.all(list.map(async (email) => {
    const code = newCode();
    await query('INSERT INTO card_keys (card_key, days, remark) VALUES (?, 0, ?)', [code, `邮件 ${email}`]);
    try {
      await mailer.sendInvite(transport, { to: email, title, link: `${site}/?invite=${code}` });
      return { email, success: true };
    } catch (e) {
      console.error('[mail] 邀请函发送失败:', e.code, e.message);
      await query('DELETE FROM card_keys WHERE card_key = ? AND status = 0', [code]);
      return { email, success: false, message: mailer.explain(e) };
    }
  })).finally(() => transport.close());
  const sent = results.filter((r) => r.success).length;
  res.json({ success: true, message: `发出 ${sent} 封${sent < results.length ? `，失败 ${results.length - sent} 封` : ''}`, results });
}));

/** 不用邀请码，直接给用户开通或取消观看权限。{ is_vip } */
router.put('/admin/user-vip/:userId', authenticateAdmin, handle('设置观看权限', async (req, res) => {
  const on = (req.body || {}).is_vip ? 1 : 0;
  const [rows] = await query('SELECT id FROM users WHERE id = ?', [req.params.userId]);
  if (!rows.length) return fail(res, '用户不存在');
  await query('UPDATE users SET is_vip = ?, vip_expire_time = NULL WHERE id = ?', [on, req.params.userId]);
  res.json({ success: true, message: on ? '已开通，永久有效' : '已取消观看权限', vip_expire_time: null });
}));

module.exports = router;
