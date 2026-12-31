/**
 * 轻量内存限速中间件（无需额外依赖）
 * ------------------------------------------------------------
 * 用于登录/注册等敏感接口，按客户端 IP 在固定时间窗口内计数，超过上限返回 429。
 * 纯内存实现，进程重启即清空；多实例部署时各算各的（够用，想要全局限速
 * 再接 Redis）。会定期清理过期窗口，避免 Map 无限增长。
 */
function createRateLimiter({ windowMs = 5 * 60 * 1000, max = 10, message = '操作过于频繁，请稍后再试', keyOf } = {}) {
  const hits = new Map(); // ip -> { count, reset }

  // 定期清理过期条目
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [ip, rec] of hits.entries()) {
      if (now > rec.reset) hits.delete(ip);
    }
  }, windowMs);
  if (timer.unref) timer.unref();

  return function rateLimit(req, res, next) {
    // 只用 req.ip：是否采信 X-Forwarded-For 由 app 的 trust proxy 决定，
    // 直接读该请求头会被客户端伪造，从而绕过限速。
    // keyOf 可改成按账号计数，避免同一出口 IP 的用户互相影响。
    const ip = (keyOf && keyOf(req)) || req.ip || 'unknown';

    const now = Date.now();
    let rec = hits.get(ip);
    if (!rec || now > rec.reset) {
      rec = { count: 0, reset: now + windowMs };
      hits.set(ip, rec);
    }
    rec.count += 1;

    if (rec.count > max) {
      const retry = Math.ceil((rec.reset - now) / 1000);
      res.set('Retry-After', String(retry));
      return res.status(429).json({ success: false, message });
    }
    next();
  };
}

module.exports = { createRateLimiter };
