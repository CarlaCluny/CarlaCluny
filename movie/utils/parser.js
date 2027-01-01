/**
 * 按次计费的解析接口（默认 api.xnuw.cloud）
 * ------------------------------------------------------------
 * 文档：GET {接口}/?key=KEY&url=编码后的视频链接 → { code: 200, url }，业务错误也是 HTTP 200，看 code。
 *
 * KEY 只放在 .env 的 PARSE_API_KEY，由这里拼上去。采集源配置会原样发给每个访客，
 * 所以后台只填不带 KEY 的地址：https://api.xnuw.cloud/?url=
 */
const { safeRequest, warmConnection } = require('./urlGuard');

const PARSE_API = new URL(process.env.PARSE_API_URL || 'https://api.xnuw.cloud/');
// 文档里的解析入口，KEY 不会发到这个域名的其他路径
const ENTRY_PATHS = new Set(['/', '/index.php', '/parse.php']);
const DIRECT_MEDIA = /^https?:\/\/[^?#]+\.(m3u8|mp4|webm|ogg)([?#]|$)/i;

const MESSAGES = {
  400: '这一集的链接解析不了，换条线路试试',
  404: '这一集暂时解析失败，换条线路试试',
  429: '解析太频繁了，请稍后再试',
};

function parseUrl(raw) {
  try {
    return new URL(String(raw).trim());
  } catch (e) {
    return null;
  }
}

/** 是不是需要服务器补 KEY 的计费解析接口 */
function isPaidParser(raw) {
  const u = parseUrl(raw);
  return !!u && u.origin === PARSE_API.origin && ENTRY_PATHS.has(u.pathname);
}

/** 配置里是否把计费接口的 KEY 写了进去（会随站点配置公开） */
function exposesParseKey(text) {
  return String(text || '')
    .split(/[\s,|]+/)
    .some((part) => {
      const u = parseUrl(part);
      return !!u && u.host === PARSE_API.host && !!u.searchParams.get('key');
    });
}

// 同一链接半小时内复用结果：提前解析的、多人看同一集的都不用再等，也不重复扣次数。
// 播放地址有时效，由对方决定；用的时候已经失效，播放页会带 fresh 重新取一次
const RESULT_TTL = 30 * 60 * 1000;
const results = new Map();
const running = new Map();

/**
 * 请求平台。线路丢包时请求经常石沉大海，15 秒没回应就再发一次：
 * 如果上一次其实已经解析好，平台会命中缓存，不会再扣次数。不同时发多个，以免重复扣费。
 */
async function callApi(target) {
  try {
    return await safeRequest(target, { timeout: 15000, reuse: true });
  } catch (e) {
    if (e.name === 'SafeUrlError' || e.response) throw e;
    console.error('[parse] 第一次请求没有回应，重试:', e.message);
    return safeRequest(target, { timeout: 20000, reuse: true });
  }
}

/** 用户打开详情页时就先和解析平台连好，点播放能少等一次握手。只建连接，不发请求，不扣次数 */
function warmPaid() {
  if ((process.env.PARSE_API_KEY || '').trim()) warmConnection(PARSE_API.href).catch(() => {});
}

/** 调用计费解析，返回 { success, url, message }；fresh 为真时不用存下的结果 */
async function resolvePaid(parser, movieUrl, fresh = false) {
  const link = String(movieUrl || '').trim();
  // 已经是直链就不用花次数
  if (DIRECT_MEDIA.test(link)) return { success: true, url: link, message: '获取成功' };
  if (!/^https?:\/\//i.test(link)) return { success: false, message: MESSAGES[400] };

  const key = (process.env.PARSE_API_KEY || '').trim();
  if (!key) {
    console.error('[parse] 没有配置解析 KEY：在 .env 里填 PARSE_API_KEY 后重启');
    return { success: false, message: '解析服务还没配置好，请联系管理员' };
  }

  const target = new URL(parseUrl(parser).pathname, PARSE_API);
  target.searchParams.set('key', key);
  target.searchParams.set('url', link);
  const done = results.get(link);
  if (!fresh && done && Date.now() - done.at < RESULT_TTL) return { success: true, url: done.url, age: Math.floor((Date.now() - done.at) / 1000), message: '获取成功' };
  if (!running.has(link)) {
    running.set(link, request(target.toString(), link).finally(() => running.delete(link)));
  }
  return running.get(link);
}

async function request(target, link) {
  const { data } = await callApi(target);
  const payload = data || {};
  if (payload.balance_warning) console.warn('[parse] 套餐次数提醒:', payload.balance_warning);

  const code = Number(payload.code);
  if (code === 200 && /^https?:\/\//i.test(payload.url)) {
    if (results.size >= 500) results.delete(results.keys().next().value);
    results.set(link, { url: payload.url, at: Date.now() });
    return { success: true, url: payload.url, message: '获取成功' };
  }
  console.error(`[parse] 解析失败 code=${payload.code}:`, payload.msg || '没有返回可用地址');
  return { success: false, message: MESSAGES[code] || '解析服务暂不可用，请联系管理员' };
}

module.exports = { PARSE_HOST: PARSE_API.host, isPaidParser, exposesParseKey, resolvePaid, warmPaid };
