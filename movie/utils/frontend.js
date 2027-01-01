/**
 * 前台和后台页面的发送方式，目的只有一个：打开得快
 * ------------------------------------------------------------
 *   1. 首页 HTML 里直接带上站点信息和首页影片，浏览器不用再来回请求两轮
 *   2. 文件名带指纹的程序文件让浏览器存一年，内容变了文件名会变，不会用到旧的
 *   3. 打包时已经用 brotli / gzip 压到最小的文件直接发，不用每次现压
 *   4. 后台文件名不变，就在地址里加版本号（按文件修改时间算），覆盖新文件后自动换新地址
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { encodeResp, readSiteInfo, toPublic, parseHome } = require('./siteInfo');
const { peekList, hotUrl } = require('./source');
const { toCards } = require('./cards');
const own = require('./own');
const { OWN_SOURCE } = require('./vip');

const PUBLIC = path.join(__dirname, '..', 'public');
const FOREVER = 'public, max-age=31536000, immutable';
const WEEK = 'public, max-age=604800';
const TYPES = { '.js': 'application/javascript; charset=UTF-8', '.css': 'text/css; charset=UTF-8' };

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- 前台 ----------

/** 首页要显示的两个分类；缓存里没有就不带，由浏览器照常请求，不让用户干等 */
function homeLists(hotDb) {
  const { api, types } = parseHome(hotDb);
  if (!api) return [];
  const first = types.length ? types[0] : '';
  const second = types.find((t) => t !== first);
  return [first, second].filter((t) => t !== undefined).flatMap((type) => {
    const hit = peekList(hotUrl(api, type, 1));
    if (!hit) return [];
    return [{ type, data: toCards(hit.list), total: Number(hit.total) || 0, pagecount: Number(hit.pagecount) || 0 }];
  });
}

/** 封面图所在的网站，让浏览器提前连上 */
function imageHosts(lists) {
  const count = new Map();
  for (const vod of lists.flatMap((l) => l.data)) {
    try {
      const { host } = new URL(vod.vod_pic);
      count.set(host, (count.get(host) || 0) + 1);
    } catch (e) {
      /* 没有封面 */
    }
  }
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([host]) => host);
}

async function sendHome(req, res, next) {
  try {
    let html = await fs.promises.readFile(path.join(PUBLIC, 'index.html'), 'utf8');
    try {
      const info = await readSiteInfo();
      if (info) {
        const lists = homeLists(info.hot_db);
        const mine = await own.shown();
        if (mine) lists.push({ api: OWN_SOURCE, type: '', data: toCards(mine.list), total: mine.total, pagecount: mine.pagecount });
        const site = { ...toPublic(info), own_title: mine && mine.title };
        const boot = JSON.stringify({ web: encodeResp({ code: 200, data: site, message: '获取成功' }), lists });
        const head =
          imageHosts(lists).map((h) => `<link rel="preconnect" href="https://${escapeHtml(h)}">`).join('') +
          // < 转义后，影片名里即使有 </script> 也跳不出来
          `<script id="boot" type="application/json">${boot.replace(/</g, '\\u003c')}</script></head>`;
        html = html.replace('</head>', () => head);
        if (info.web_title) html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(info.web_title)}</title>`);
      }
    } catch (e) {
      console.error('[frontend] 首页数据没带上，由浏览器自己请求:', e.message);
    }
    res.set('Cache-Control', 'no-cache').type('html').send(html);
  } catch (e) {
    next(e);
  }
}

/** 有压缩好的版本就发压缩版 */
function sendPacked(req, res, next) {
  const accept = String(req.headers['accept-encoding'] || '');
  const [encoding, suffix] = /\bbr\b/.test(accept) ? ['br', '.br'] : /\bgzip\b/.test(accept) ? ['gzip', '.gz'] : [];
  res.vary('Accept-Encoding');
  res.set('Cache-Control', FOREVER);
  const file = path.join(PUBLIC, req.path);
  if (!encoding || !fs.existsSync(file + suffix)) return next();
  res.set({ 'Content-Encoding': encoding, 'Content-Type': TYPES[path.extname(file)] });
  res.sendFile(file + suffix, { cacheControl: false });
}

// ---------- 后台 ----------

/** 后台文件的版本号：任何一个文件换了就变 */
async function consoleVersion() {
  const dir = path.join(PUBLIC, 'console', 'assets');
  const hash = crypto.createHash('md5');
  for (const name of (await fs.promises.readdir(dir)).sort()) {
    const { size, mtimeMs } = await fs.promises.stat(path.join(dir, name));
    hash.update(`${name}|${size}|${mtimeMs}\n`);
  }
  return hash.digest('hex').slice(0, 10);
}

async function sendConsole(req, res, next) {
  try {
    const html = await fs.promises.readFile(path.join(PUBLIC, 'console', 'index.html'), 'utf8');
    const version = await consoleVersion();
    res.set('Cache-Control', 'no-cache').type('html').send(html.replace(/(["'])\.\/assets\//g, `$1/console/v-${version}/assets/`));
  } catch (e) {
    next(e);
  }
}

const files = (dir, cache) =>
  express.static(path.join(PUBLIC, dir), { index: false, redirect: false, setHeaders: (res) => res.set('Cache-Control', cache) });

/** 放在业务路由之后 */
function mountFrontend(app) {
  app.get(/^\/(assets\/[\w.-]+\.(js|css)|hls\.min\.js)$/, sendPacked);
  app.use('/assets', files('assets', FOREVER));
  // 程序文件不存在就明确报 404，不能拿首页顶替，否则浏览器会把首页当程序存一年
  app.use('/assets', (req, res) => res.status(404).set('Cache-Control', 'no-store').type('text').send('文件不存在'));
  app.use('/images', files('images', WEEK));
  app.use(/^\/console\/v-[0-9a-f]{10}/, files('console', FOREVER));
  app.get(['/console/', '/console/index.html'], (req, res, next) => (req.path === '/console' ? res.redirect('/console/') : sendConsole(req, res, next)));
  app.get(['/', '/index.html'], sendHome);
  app.use(express.static(PUBLIC, { index: false }));
}

module.exports = { mountFrontend, sendHome, sendConsole };
