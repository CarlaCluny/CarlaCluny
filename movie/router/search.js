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
const { isVipSource, canWatchVip, lockVod } = require('../utils/vip');
const { isPaidParser, resolvePaid } = require('../utils/parser');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();

const API_QUERY = process.env.API_QUERY || '?ac=detail';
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

function toList(data) {
  if (data && Array.isArray(data.list)) return data.list;
  if (data && data.msg) console.error('[search] 采集源没有返回数据:', data.msg);
  return [];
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
  const { api, keyword, page = 1 } = req.body || {};
  const base = decodeApiUrl(api);
  if (!base) {
    return res.json({ success: false, message: '搜索失败，请稍后再试', data: [] });
  }
  try {
    const url =
      String(base) +
      API_QUERY +
      '&wd=' +
      encodeURIComponent(keyword || '') +
      '&pg=' +
      encodeURIComponent(page);
    const response = await safeRequest(url, { timeout: 12000 });
    const vipOnly = await isVipSource(base);
    const list = toList(response.data).map((v) => (vipOnly ? lockVod(v) : v));
    res.json({
      success: list.length > 0,
      message: list.length > 0 ? '搜索成功' : '啊欧，没有找到相关数据',
      data: list.map(sanitizeVod),
    });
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
    const url = String(base) + API_QUERY + '&ids=' + encodeURIComponent(ids === undefined ? '' : ids);
    const response = await safeRequest(url, { timeout: 12000 });
    const list = toList(response.data);
    if (!list.length) {
      return res.json({ success: false, message: '啊欧，没有找到相关的数据', data: [] });
    }
    const locked = (await isVipSource(base)) && !(await canWatchVip(req));
    res.json({ success: true, data: sanitizeVod(locked ? lockVod(list[0], true) : list[0]) });
  } catch (err) {
    console.error('[search] 获取详情失败:', err.message);
    res.json({
      success: false,
      message: isTimeout(err) ? '获取信息超时' : '获取信息失败',
      data: [],
    });
  }
});

// ---------- 播放地址二次解析 ----------
// 计费解析每次都花钱：会员专享时只给会员用，并按账号限速，防止被脚本刷光次数
const paidLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: '解析太频繁了，请稍后再试',
  keyOf: (req) => req.paidUser,
});

async function guardPaidParser(req, res, next) {
  try {
    const parser = decodeApiUrl((req.body || {}).jsonUrl);
    if (!isPaidParser(parser)) return next();
    const member = await canWatchVip(req);
    if (!member && (await isVipSource(parser))) {
      return res.json({ success: false, message: '本片为会员专享，开通会员后即可观看' });
    }
    if (member) req.paidUser = req.headers.authorization;
    paidLimiter(req, res, next);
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
    if (isPaidParser(parser)) return res.json(await resolvePaid(parser, movieUrl));
    const url = String(parser) + (movieUrl === undefined || movieUrl === null ? '' : String(movieUrl));
    const response = await safeRequest(url, { timeout: 15000 });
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
