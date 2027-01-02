/**
 * 出站请求安全校验（SSRF 防护）
 * ------------------------------------------------------------
 * 后端有几个接口允许前端传入采集源 / 解析接口地址，再由服务器去请求。
 * 如果不加限制，任何人都能让你的服务器去访问内网资源：
 *   - 127.0.0.1 / 局域网段（192.168.x、10.x、172.16~31.x）
 *   - 云主机元数据地址（169.254.169.254，能拿到实例凭据）
 *   - 各类容器 / 内网面板端口
 *
 * 这里做三件事：
 *   1. 只放行 http / https，拒绝带账号密码的 URL、拒绝各种非标准 IP 写法
 *      （十进制 2130706433、八进制 0177.0.0.1、十六进制 0x7f.0.0.1 等）
 *   2. 域名先解析成 IP，逐个校验，命中内网 / 环回 / 保留段直接拒绝
 *   3. 请求时把连接的目标 IP 锁定在刚校验过的那个结果上（防 DNS 重绑定），
 *      并手动处理重定向，每一跳都重新校验
 *
 * 如果确实需要采集自己内网的自建源，在 .env 里配置：
 *   SSRF_ALLOW_HOSTS=api.my-lan.local,10.0.0.8
 * 白名单只对完全一致的主机名生效，不做通配。
 */

const dns = require('dns');
const net = require('net');
const http = require('http');
const https = require('https');
const axios = require('axios');

const DEFAULT_TIMEOUT = 10000;
const MAX_REDIRECTS = 3;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_BODY_BYTES = 1 * 1024 * 1024;

const ALLOW_HOSTS = new Set(
  String(process.env.SSRF_ALLOW_HOSTS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'instance-data',
]);

const BLOCKED_SUFFIXES = ['.local', '.internal', '.localhost', '.home.arpa', '.lan', '.intranet'];

// IPv4 保留 / 内网段
const V4_BLOCKS = [
  ['0.0.0.0', 8], // 本网络
  ['10.0.0.0', 8], // 私有
  ['100.64.0.0', 10], // 运营商级 NAT
  ['127.0.0.0', 8], // 环回
  ['169.254.0.0', 16], // 链路本地 / 云元数据
  ['172.16.0.0', 12], // 私有
  ['192.0.0.0', 24], // IETF 协议分配
  ['192.0.2.0', 24], // 文档示例
  ['192.88.99.0', 24], // 6to4 中继
  ['192.168.0.0', 16], // 私有
  ['198.18.0.0', 15], // 基准测试
  ['198.51.100.0', 24], // 文档示例
  ['203.0.113.0', 24], // 文档示例
  ['224.0.0.0', 4], // 组播
  ['240.0.0.0', 4], // 保留 / 广播
];

class SafeUrlError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SafeUrlError';
    this.code = 'SSRF_BLOCKED';
  }
}

function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function isBlockedIPv4(ip) {
  const value = ipv4ToInt(ip);
  if (value === null) return true;
  return V4_BLOCKS.some(([base, prefix]) => {
    const baseValue = ipv4ToInt(base);
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (value & mask) === (baseValue & mask);
  });
}

/**
 * 兼容 inet_aton 的各种写法：127.1 / 2130706433 / 0x7f.0.0.1 / 0177.0.0.1
 * 这些写法浏览器和 curl 都认，是最常用的绕过手段，必须先规范化再判断。
 */
function parseLooseIPv4(host) {
  const parts = host.split('.');
  if (!parts.length || parts.length > 4) return null;
  const nums = [];
  for (const part of parts) {
    if (!part) return null;
    let value;
    if (/^0x[0-9a-f]+$/i.test(part)) value = parseInt(part, 16);
    else if (/^0[0-7]+$/.test(part)) value = parseInt(part, 8);
    else if (/^[0-9]+$/.test(part)) value = parseInt(part, 10);
    else return null;
    if (!Number.isFinite(value) || value < 0) return null;
    nums.push(value);
  }
  const last = nums.pop();
  if (!Number.isFinite(last) || last >= Math.pow(256, 4 - nums.length)) return null;
  if (nums.some((n) => n > 255)) return null;
  let value = last;
  nums.forEach((n, i) => {
    value += n * Math.pow(256, 3 - i);
  });
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.');
}

function isBlockedIPv6(ip) {
  const s = ip.toLowerCase().split('%')[0];
  if (s === '::' || s === '::1') return true;
  // fe80::/10 链路本地
  if (/^fe[89ab]/.test(s)) return true;
  // fec0::/10 站点本地（已废弃，但仍可能被路由到内网）
  if (/^fe[cdef]/.test(s)) return true;
  // fc00::/7 唯一本地地址
  if (/^f[cd]/.test(s)) return true;
  // IPv4 映射 ::ffff:192.168.1.1 / ::ffff:c0a8:101
  const mappedDotted = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mappedDotted) return isBlockedIPv4(mappedDotted[1]);
  const mappedHex = s.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return isBlockedIPv4([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join('.'));
  }
  // 6to4 2002:aabb:ccdd::/48
  const sixToFour = s.match(/^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4})/);
  if (sixToFour) {
    const hi = parseInt(sixToFour[1], 16);
    const lo = parseInt(sixToFour[2], 16);
    return isBlockedIPv4([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join('.'));
  }
  // NAT64 64:ff9b::/96（点分十进制写法）
  const nat64 = s.match(/^64:ff9b::(\d+\.\d+\.\d+\.\d+)$/);
  if (nat64) return isBlockedIPv4(nat64[1]);
  // NAT64 十六进制写法 64:ff9b::a9fe:a9fe（之前漏掉，可绕过打云元数据 169.254.169.254）
  const nat64Hex = s.match(/^64:ff9b::([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (nat64Hex) {
    const hi = parseInt(nat64Hex[1], 16);
    const lo = parseInt(nat64Hex[2], 16);
    return isBlockedIPv4([(hi >> 8) & 255, hi & 255, (lo >> 8) & 255, lo & 255].join('.'));
  }
  return false;
}

function isBlockedAddress(ip) {
  if (net.isIPv4(ip)) return isBlockedIPv4(ip);
  if (net.isIPv6(ip)) return isBlockedIPv6(ip);
  return true; // 认不出来的格式一律不放行
}

// 域名查询记 5 分钟；过期后一小时内先用旧的，同时在后台更新，用户不用等。用之前仍会逐个校验 IP
const DNS_TTL = 5 * 60 * 1000;
const DNS_KEEP = 60 * 60 * 1000;
const dnsCache = new Map();

function lookupNow(host) {
  return new Promise((resolve, reject) => {
    dns.lookup(host, { all: true, verbatim: true }, (err, addresses) => {
      if (err) return reject(new SafeUrlError('域名解析失败: ' + host));
      const list = (addresses || []).map((item) => item.address);
      if (dnsCache.size > 200) dnsCache.clear();
      if (list.length) dnsCache.set(host, { list, at: Date.now() });
      resolve(list);
    });
  });
}

async function lookupAll(host) {
  const hit = dnsCache.get(host);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (age < DNS_TTL) return hit.list;
  const job = lookupNow(host);
  if (age >= DNS_KEEP) return job;
  job.catch(() => {});
  return hit.list;
}

/**
 * 抢先建连接
 * 线路丢包时最慢的是握手：丢一个包，系统要等 1、3、7 秒才重发。所以迟迟没连上就再开一条，
 * 谁先通用谁。这时请求还没发出去，按次计费的接口不会被重复扣次数。
 */
const DIAL_AT = [0, 600, 1500, 3000, 6000];
const DIAL_LIMIT = 12000;
const SPARE_KEEP = 50 * 1000;

function dialFirst(dial, options, readyEvent) {
  return new Promise((resolve, reject) => {
    const pending = new Set();
    const timers = [];
    const finish = (settle, value) => {
      timers.forEach(clearTimeout);
      pending.delete(value);
      for (const socket of pending) socket.destroy();
      pending.clear();
      settle(value);
    };
    const start = () => {
      const socket = dial(options);
      pending.add(socket);
      socket.once(readyEvent, () => pending.has(socket) && finish(resolve, socket));
      socket.on('error', (err) => {
        // 对方明确拒绝，再开几条也一样
        if (pending.delete(socket) && !pending.size) finish(reject, err);
      });
    };
    for (const delay of DIAL_AT) timers.push(setTimeout(start, delay));
    timers.push(
      setTimeout(() => finish(reject, Object.assign(new Error('连接超时'), { code: 'ETIMEDOUT' })), DIAL_LIMIT)
    );
  });
}

function racingAgent(isHttps, options) {
  const agent = isHttps ? new https.Agent(options) : new http.Agent(options);
  const dial = agent.createConnection.bind(agent);
  const connect = (opts) => dialFirst(dial, opts, isHttps ? 'secureConnect' : 'connect');
  let ahead = null; // 提前连的那一条，可能还在握手

  agent.createConnection = (opts, done) => {
    const prepared = ahead;
    ahead = null;
    Promise.resolve(prepared)
      .catch(() => null)
      .then((socket) => (socket && !socket.destroyed && socket.writable ? socket : connect(opts)))
      .then((socket) => done(null, socket), done);
  };

  /** 提前连好一条备着，50 秒没用上就关掉 */
  agent.warm = async (url) => {
    if (ahead || Object.keys(agent.freeSockets).length) return;
    const servername = net.isIP(url.hostname) ? '' : url.hostname;
    const job = connect({ ...agent.options, host: url.hostname, port: url.port || (isHttps ? 443 : 80), servername });
    const forget = () => {
      if (ahead === job) ahead = null;
    };
    ahead = job;
    job.catch(forget);
    const socket = await job;
    socket.once('close', forget);
    setTimeout(() => {
      if (ahead === job) socket.destroy();
    }, SPARE_KEEP).unref();
  };
  return agent;
}

// 复用连接：线路丢包时重新握手最慢。键里带上校验过的 IP，连接不会串到别的地址
const agents = new Map();

function reusableAgent(url, pinned, agentOptions) {
  const key = `${url.protocol}//${url.host}|${pinned || ''}`;
  let agent = agents.get(key);
  if (!agent) {
    if (agents.size >= 50) {
      const [oldKey, old] = agents.entries().next().value;
      old.destroy();
      agents.delete(oldKey);
    }
    const options = { ...agentOptions, keepAlive: true, maxFreeSockets: 4, timeout: 60000 };
    agent = racingAgent(url.protocol === 'https:', options);
    agents.set(key, agent);
  }
  return agent;
}

/**
 * 校验一个 URL 是否可以由服务器出站访问。
 * 通过则返回 { url, host, addresses }，addresses 为 null 表示命中白名单。
 */
async function assertSafeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) throw new SafeUrlError('URL 为空');

  let url;
  try {
    url = new URL(rawUrl.trim());
  } catch (e) {
    throw new SafeUrlError('URL 格式不合法');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SafeUrlError('只允许 http / https 协议');
  }
  if (url.username || url.password) {
    throw new SafeUrlError('URL 不允许携带账号密码');
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) throw new SafeUrlError('URL 缺少主机名');
  if (host.length > 253) throw new SafeUrlError('主机名过长');

  // 白名单：完全一致才放行（给自建内网采集源留的口子）
  if (ALLOW_HOSTS.has(host)) {
    return { url, host, addresses: null };
  }

  if (BLOCKED_HOSTNAMES.has(host)) throw new SafeUrlError('禁止访问的主机: ' + host);
  for (const suffix of BLOCKED_SUFFIXES) {
    if (host.endsWith(suffix)) throw new SafeUrlError('禁止访问的内网域名: ' + host);
  }

  const looseV4 = parseLooseIPv4(host);
  let addresses;
  if (looseV4) {
    addresses = [looseV4];
  } else if (net.isIPv6(host)) {
    addresses = [host];
  } else {
    addresses = await lookupAll(host);
  }

  if (!addresses.length) throw new SafeUrlError('域名没有解析结果: ' + host);
  for (const address of addresses) {
    if (isBlockedAddress(address)) {
      throw new SafeUrlError('禁止访问的地址: ' + host + ' -> ' + address);
    }
  }

  return { url, host, addresses };
}

function pinTo(pinned) {
  if (!pinned) return {};
  const family = net.isIPv6(pinned) ? 6 : 4;
  // Node 20+ 默认以 { all: true } 调用 lookup，此时必须回调数组
  const lookup = (hostname, options, callback) =>
    options && options.all ? callback(null, [{ address: pinned, family }]) : callback(null, pinned, family);
  return { lookup };
}

/** 提前和某个网站连好，随后的 safeRequest（reuse）不用再等握手；连不上也不影响后面的请求 */
async function warmConnection(rawUrl) {
  const { url, addresses } = await assertSafeUrl(rawUrl);
  const pinned = addresses && addresses[0];
  await reusableAgent(url, pinned, pinTo(pinned)).warm(url);
}

/** 两个地址是不是同一家网站：主机名一样，或者主域名一样（a.quark.cn 和 b.quark.cn） */
function sameSite(a, b) {
  const [x, y] = [new URL(a).hostname, new URL(b).hostname];
  const main = (host) => (net.isIP(host) ? host : host.split('.').slice(-2).join('.'));
  return x === y || main(x) === main(y);
}

/**
 * 安全出站请求。用法与 axios 基本一致，返回 axios response。
 * options: { method, data, headers, timeout, maxRedirects, responseType,
 *            reuse（复用连接）, signal, onDownloadProgress }
 */
async function safeRequest(rawUrl, options = {}) {
  const timeout = options.timeout || DEFAULT_TIMEOUT;
  const maxRedirects = Number.isInteger(options.maxRedirects) ? options.maxRedirects : MAX_REDIRECTS;
  const headers = { ...(options.headers || {}) };

  let currentUrl = rawUrl;
  let method = String(options.method || 'GET').toUpperCase();
  let data = options.data;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const { url, addresses } = await assertSafeUrl(currentUrl);
    const isHttps = url.protocol === 'https:';

    // 把连接目标钉死在刚校验过的 IP 上，避免解析结果被换掉（DNS 重绑定）
    const pinned = addresses && addresses[0];
    const agentOptions = { keepAlive: false, timeout, ...pinTo(pinned) };
    let agent;
    if (options.reuse) agent = reusableAgent(url, pinned, agentOptions);
    else agent = isHttps ? new https.Agent(agentOptions) : new http.Agent(agentOptions);

    const response = await axios.request({
      url: url.toString(),
      method,
      headers,
      data,
      timeout,
      maxRedirects: 0,
      proxy: false,
      httpAgent: isHttps ? undefined : agent,
      httpsAgent: isHttps ? agent : undefined,
      maxContentLength: options.responseType === 'stream' ? -1 : MAX_RESPONSE_BYTES, // 视频是边收边转发的，不占内存
      maxBodyLength: MAX_BODY_BYTES,
      validateStatus: (status) => status >= 200 && status < 400,
      responseType: options.responseType || 'json',
      signal: options.signal,
      onDownloadProgress: options.onDownloadProgress,
    });

    if (response.status >= 300 && response.status < 400 && response.headers.location) {
      const nextUrl = new URL(response.headers.location, url).toString();
      if (response.data && response.data.destroy) response.data.destroy();
      if (!sameSite(url, nextUrl)) delete headers.Cookie; // 登录信息不带到别的网站
      // 301/302/303 对非 GET 请求按浏览器行为降级为 GET
      if (
        response.status === 303 ||
        ((response.status === 301 || response.status === 302) && method !== 'GET' && method !== 'HEAD')
      ) {
        method = 'GET';
        data = undefined;
      }
      currentUrl = nextUrl;
      continue;
    }

    return response;
  }

  throw new SafeUrlError('重定向次数超过限制');
}

/**
 * 同 safeRequest，用在取视频上：迟迟没有回应就再发一次，谁先回应用谁。
 * 视频线路时不时有一条连接一直没动静，干等到超时要好几秒
 */
const ASK_AT = [0, 1500, 3500];

function quickRequest(rawUrl, options = {}) {
  return new Promise((resolve, reject) => {
    const sent = new Set();
    let waiting = 0;
    let over = false;
    let timers = [];
    const finish = (settle, value, winner) => {
      over = true;
      timers.forEach(clearTimeout);
      for (const stop of sent) if (stop !== winner) stop.abort();
      settle(value);
    };
    const ask = () => {
      const stop = new AbortController();
      sent.add(stop);
      waiting++;
      safeRequest(rawUrl, { ...options, signal: stop.signal }).then(
        (response) => {
          if (!over) return finish(resolve, response, stop);
          if (response.data && response.data.destroy) response.data.destroy();
        },
        (error) => {
          waiting--;
          if (over) {
            if (error.response && error.response.data && error.response.data.destroy) error.response.data.destroy();
          } else if (error.response || !(error.code || error.request)) {
            finish(reject, error, stop); // 被明确拒绝，再发也一样；回应里的数据流由要的人处理
          } else if (!waiting) {
            if (sent.size >= ASK_AT.length) return finish(reject, error, stop);
            clearTimeout(timers[sent.size]); // 还没到下一次就断了，马上再发
            ask();
          }
        }
      );
    };
    timers = ASK_AT.map((delay) => setTimeout(ask, delay));
  });
}

module.exports = {
  SafeUrlError,
  assertSafeUrl,
  safeRequest,
  quickRequest,
  sameSite,
  warmConnection,
  isBlockedAddress,
};
