/**
 * 需要邀请码才能看的采集源
 * ------------------------------------------------------------
 * 邀请码模式打开后（vip_switch = yes），采集源里「需要邀请码才能看」为 yes 的源，
 * 播放地址只发给用过邀请码的账号（和已登录的管理员）。限制放在后端：
 * 其他人的响应里没有地址，改前端或直接调接口都拿不到。
 * 代码和字段里的 vip 都是这个意思，沿用旧名，不用改库。
 *
 * search_api 每行：名称,接口,排除ID,会员才能看,允许试看,内置播放器,弹幕接口,解析接口
 */
const jwt = require('jsonwebtoken');
const { db } = require('../db/index');
const { USER_JWT_SECRET, ADMIN_JWT_SECRET } = require('./secrets');

const LOCKED_URL = 'vip-only';
/** 自有资源（utils/own.js）在前后端之间的采集源代号，它没有接口地址 */
const OWN_SOURCE = 'own';
// 播放、下载、跳转类字段一律不给非会员；这两个只是线路名和分隔符，保留
const PLAY_FIELD = /play|down|jump|^dl$/i;
const KEEP_FIELDS = new Set(['vod_play_from', 'vod_play_note']);

const lines = (text) => String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);

function hostOf(url) {
  try {
    return new URL(String(url).trim()).hostname.toLowerCase().replace(/\.$/, '');
  } catch (e) {
    return '';
  }
}

/** 会员是否有效：到期的不算，没有到期时间的视为长期 */
function isActiveVip(user) {
  if (Number(user.is_vip) !== 1) return false;
  return !user.vip_expire_time || new Date(user.vip_expire_time) >= new Date();
}

/**
 * 这个采集源是否会员专享。
 * 只要配置了会员源，就只放行后台明确配置为免费的域名；没配置过的地址一律按会员源处理，
 * 避免用别名域名或跳转地址绕过去。
 */
async function isVipSource(api) {
  const [rows] = await db
    .promise()
    .query('SELECT vip_switch, search_api, hot_db, short, short_search FROM web_info WHERE id = 1');
  const info = rows[0];
  if (!info || info.vip_switch !== 'yes') return false;
  if (api === OWN_SOURCE) return true;

  const sources = lines(info.search_api).map((line) => {
    const cols = line.split(',').map((s) => s.trim());
    return { host: hostOf(cols[1]), vip: (cols[3] || 'yes') !== 'no' };
  });
  const vipHosts = new Set(sources.filter((s) => s.vip && s.host).map((s) => s.host));
  if (!vipHosts.size) return false;

  const freeHosts = new Set(sources.filter((s) => !s.vip).map((s) => s.host));
  freeHosts.add(hostOf(lines(info.hot_db)[0]));
  freeHosts.add(hostOf(lines(info.short)[0]));
  for (const line of lines(info.short_search)) freeHosts.add(hostOf(line.split(',')[1]));

  const host = hostOf(api);
  return !host || vipHosts.has(host) || !freeHosts.has(host);
}

function verify(token, secret) {
  try {
    return jwt.verify(token, secret);
  } catch (e) {
    return null;
  }
}

/** 当前请求能否看会员内容：有效会员，或管理员 */
async function canWatchVip(req) {
  const token = String(req.headers.authorization || '').split(' ')[1];
  if (!token) return false;

  const admin = verify(token, ADMIN_JWT_SECRET);
  if (admin && admin.type !== 'user') return true;

  const user = verify(token, USER_JWT_SECRET);
  if (!user || !user.id) return false;
  const [rows] = await db
    .promise()
    .query('SELECT status, is_vip, vip_expire_time, pc_token, mobile_token FROM users WHERE id = ?', [user.id]);
  const row = rows[0];
  if (!row || Number(row.status) !== 1) return false;
  // 在别处登录后旧登录态失效，与账号接口口径一致
  if (user.device && row[user.device === 'pc' ? 'pc_token' : 'mobile_token'] !== token) return false;
  return isActiveVip(row);
}

/** 保留线路和集名，把每一集的地址换成占位符 */
function maskEpisodes(raw) {
  const maskOne = (ep, i) => {
    if (!ep.trim()) return '';
    const cut = ep.lastIndexOf('$');
    const name = cut > 0 ? ep.slice(0, cut) : '第' + (i + 1) + '集';
    return name + '$' + LOCKED_URL;
  };
  return String(raw || '')
    .split('$$$')
    .map((line) => line.split('#').map(maskOne).join('#'))
    .join('$$$');
}

/** 去掉播放相关字段；keepEpisodes 时保留选集列表供页面展示 */
function lockVod(vod, keepEpisodes = false) {
  const out = {};
  for (const [key, value] of Object.entries(vod)) {
    if (KEEP_FIELDS.has(key) || !PLAY_FIELD.test(key)) out[key] = value;
  }
  out.vod_play_url = keepEpisodes ? maskEpisodes(vod.vod_play_url) : '';
  out.vip_locked = true;
  return out;
}

module.exports = { OWN_SOURCE, isActiveVip, isVipSource, canWatchVip, lockVod };
