/**
 * 采集数据转发模块
 * ------------------------------------------------------------
 * 前端把采集源地址（api）、解析接口、弹幕接口传到后端，由后端去请求。
 * 这四个接口全部走 utils/urlGuard 的 safeRequest：
 *   - 只允许 http / https
 *   - 目标解析到内网 / 环回 / 云元数据地址一律拒绝
 *   - 重定向逐跳校验，不允许跳出公网范围
 *   - 响应体有大小上限，避免被超大响应拖垮
 */
const express = require('express');
const { safeRequest } = require('../utils/urlGuard');
const { sanitizeVod } = require('../utils/sanitize');
const { toCards } = require('../utils/cards');
const { isVipSource, canWatchVip, lockVod } = require('../utils/vip');
const own = require('../utils/own');
const { resolveOwn } = require('../utils/relay');
const { isPaidParser, resolvePaid, warmPaid } = require('../utils/parser');
const { getVod } = require('../utils/source');
const titles = require('../utils/titles');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const DANMAKU_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36';

/**
 * 还原前端编码过的采集源地址：enc_<base64>_<salt>
 * 不是这个格式就原样返回。
 */
function decodeApiUrl(raw) {
  try {
    if (!raw || typeof raw !== 'string' || !raw.startsWith('enc_')) return raw;
    const segments = raw.split('_');
    if (segments.length < 3) return raw;
    const body = segments.slice(1, -1).join('_');
    return decodeURIComponent(Buffer.from(body, 'base64').toString());
  } catch (e) {
    console.error('[search] 接口地址解码失败:', e.message);
    return '';
  }
}

function isTimeout(err) {
  return !!err && (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || err.code === 'ESOCKETTIMEDOUT');
}

function logEmpty(msg) {
  if (msg) console.error('[search] 采集源没有返回数据:', msg);
}

// ---------- 代理预检（浏览器跨域预请求） ----------
router.options('/proxy/*', (req, res) => {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Range, User-Agent',
    'Access-Control-Max-Age': '86400',
  });
  res.status(200).end();
});

// ---------- 搜索 ----------
router.post('/search', async (req, res) => {
  const { api, brief } = req.body || {}; // brief：只要卡片上的几项
  const keyword = String((req.body || {}).keyword || '').trim().slice(0, 100);
  const page = Math.max(1, Math.floor(Number((req.body || {}).page)) || 1);
  const base = decodeApiUrl(api);
  if (!base) {
    return res.json({ success: false, message: '搜索失败，请稍后再试', data: [] });
  }
  try {
    const result = own.isOwn(base) ? await own.list({ keyword, page }) : await titles.search(String(base), keyword, page);
    if (!result.list.length) logEmpty(result.msg);
    const found = result.list.length > 0;
    const reply = { success: found, message: found ? '搜索成功' : '啊欧，没有找到相关数据', near: !!result.near, more: result.more };
    if (brief) return res.json({ ...reply, data: toCards(result.list) });
    const vipOnly = await isVipSource(base);
    res.json({ ...reply, data: result.list.map((v) => sanitizeVod(vipOnly ? lockVod(v) : v)) });
  } catch (err) {
    console.error('[search] 搜索失败:', err.message);
    res.json({
      success: false,
      message: isTimeout(err) ? '搜索超时啦，请稍后再试' : '搜索失败，请稍后再试',
      data: [],
    });
  }
});

// ---------- 详情 ----------
router.post('/detail', async (req, res) => {
  const { api, ids } = req.body || {};
  const base = decodeApiUrl(api);
  if (!base) {
    return res.json({ success: false, message: '获取信息失败', data: [] });
  }
  try {
    const id = ids === undefined ? '' : String(ids);
    const { vod, msg } = own.isOwn(base) ? await own.getOwnVod(id) : await getVod(String(base), id);
    if (!vod) {
      logEmpty(msg);
      return res.json({ success: false, message: '啊欧，没有找到相关的数据', data: [] });
    }
    const locked = (await isVipSource(base)) && !(await canWatchVip(req));
    res.json({ success: true, data: sanitizeVod(locked ? lockVod(vod, true) : vod) });
    if (!locked && !own.isOwn(base)) warmPaid();
  } catch (err) {
    console.error('[search] 获取详情失败:', err.message);
    res.json({
      success: false,
      message: isTimeout(err) ? '采集源响应太慢，请再试一次' : '获取信息失败，请再试一次',
      data: [],
    });
  }
});

// ---------- 播放地址二次解析 ----------
// 计费解析每次都花钱，自有资源用的是站长的夸克账号：只给能看的账号用，并按账号限速，防止被脚本刷
const paidLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: '解析太频繁了，请稍后再试',
  keyOf: (req) => req.paidUser,
});

// 提前解析单独算，不占用户真正点播放的次数；超过了就不提前取，点播放时照常
const aheadLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 12, keyOf: (req) => req.paidUser });

async function guardPaidParser(req, res, next) {
  try {
    const parser = decodeApiUrl((req.body || {}).jsonUrl);
    if (!isPaidParser(parser) && !own.isOwn(parser)) return next();
    const member = await canWatchVip(req);
    if (!member && (await isVipSource(parser))) {
      return res.json({ success: false, message: '请登录后观看，没有账号先用邀请码注册' });
    }
    if (member) req.paidUser = req.headers.authorization;
    (req.body.ahead === true ? aheadLimiter : paidLimiter)(req, res, next);
  } catch (err) {
    console.error('[parse] 权限检查失败:', err.message);
    res.json({ success: false, message: '解析失败，请稍后重试' });
  }
}

router.post('/json', guardPaidParser, async (req, res) => {
  let { jsonUrl, movieUrl } = req.body || {};
  const parser = decodeApiUrl(jsonUrl);
  if (!parser) {
    return res.json({ success: false, message: '解析失败，请联系管理员' });
  }
  try {
    if (own.isOwn(parser)) {
      const { fresh, relay } = req.body;
      const origin = `${req.protocol}://${req.get('host')}`;
      return res.json(await resolveOwn({ movieUrl, fresh: fresh === true, relay: relay === true, viewer: req.paidUser || req.ip, origin }));
    }
    if (isPaidParser(parser)) return res.json(await resolvePaid(parser, movieUrl, req.body.fresh === true));
    const url = String(parser) + (movieUrl === undefined || movieUrl === null ? '' : String(movieUrl));
    const response = await safeRequest(url, { timeout: 15000, reuse: true });
    const payload = response.data || {};
    if (Number(payload.code) === 200 && payload.url) {
      return res.json({ success: true, url: payload.url, message: '获取成功' });
    }
    res.json({ success: false, message: '解析失败，请稍后重试' });
  } catch (err) {
    console.error('[search] 播放地址解析失败:', err.message);
    res.json({
      success: false,
      message: isTimeout(err) ? '解析超时，请稍后再试' : '解析失败，请联系管理员',
    });
  }
});

// ---------- 弹幕 ----------
router.post('/danmaku', async (req, res) => {
  const { url } = req.body || {};
  const target = decodeApiUrl(url);
  if (!target) return res.json({ danmuku: [] });
  try {
    const response = await safeRequest(target, {
      timeout: 12000,
      headers: { 'User-Agent': DANMAKU_UA },
    });
    // 只回弹幕字段，否则能借这个接口原样读到会员源的播放地址
    const list = response.data && response.data.danmuku;
    res.json({ danmuku: Array.isArray(list) ? list : [] });
  } catch (err) {
    console.error('[search] 弹幕获取失败:', err.message);
    res.json({ danmuku: [] });
  }
});

module.exports = router;
