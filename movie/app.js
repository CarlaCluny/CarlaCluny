/**
 * 影视站 v9.0.0 — 后端入口
 *
 * 挂载关系：
 *   /admin  → 后台管理接口（JWT + bcrypt 鉴权）
 *   /api    → 前台业务接口（web / search / hot）
 *   /auth   → 前台用户登录注册
 *   /vip    → 邀请码与观看权限（后台）
 *   /       → public/ 中的前端构建产物
 */
require('dotenv').config();

const path = require('path');
const express = require('express');
const http = require('http');

const app = express();
const PORT = process.env.APP_PORT || 3000;
const server = http.createServer(app);

// ---------- 基础中间件 ----------
app.disable('x-powered-by'); // 不暴露技术栈
// 只采信本机反代（nginx）附加的 X-Forwarded-For；反代在别的机器上时用 TRUST_PROXY 填它的 IP/网段
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback');
app.use(express.json({ limit: '1mb' })); // 限制请求体，避免超大 JSON 撑爆内存

// 基础安全响应头（不引入 helmet，保持零额外依赖）
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  next();
});

// ---------- 敏感接口限速 ----------
const { createRateLimiter } = require('./middleware/rateLimit');
const authLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 10, message: '尝试过于频繁，请 5 分钟后再试' });
// 登录、注册、填邀请码按 IP 限速，缓解撞库和猜邀请码
app.use(['/auth/login', '/auth/register', '/auth/redeem', '/auth/invite-check', '/admin/login'], authLimiter);

// ---------- 业务路由 ----------
const adminRouter = require('./router/admin');
const webRouter = require('./router/web');
const searchRouter = require('./router/search');
const hotRouter = require('./router/hot');
const authRouter = require('./router/auth');
const vipRouter = require('./router/vip');
const ownRouter = require('./router/own');
const wishRouter = require('./router/wish');
const { router: streamRouter } = require('./utils/relay');

app.use('/admin/own', ownRouter);
app.use('/admin/wish', wishRouter);
app.use('/admin', adminRouter);
app.use('/api/own', streamRouter);
app.use('/api', webRouter);
app.use('/api', searchRouter);
app.use('/api', hotRouter);
app.use('/auth', authRouter);
app.use('/vip', vipRouter);

// 前台、后台页面和静态文件（放在业务路由之后，避免遮挡接口）
const { mountFrontend, sendHome, sendConsole } = require('./utils/frontend');
mountFrontend(app);

// ---------- SPA 回落 ----------
// 后台是独立的一套前端，挂在 /console 下，任何子路径都返回它自己的 index.html。
// 这一条必须在前台回落之前，否则刷新 /console/xxx 会被前台吞掉。
app.get('/console*', sendConsole);

// 前台 SPA：非接口路径一律交给前端路由处理
app.get('*', (req, res, next) => {
  const apiPrefix = ['/api', '/auth', '/vip', '/admin'];
  if (apiPrefix.some((p) => req.path === p || req.path.startsWith(p + '/'))) {
    return next();
  }
  sendHome(req, res, next);
});

// ---------- 统一错误处理 ----------
// 对外只返回通用文案，细节仅记录到服务端日志，避免泄露堆栈/实现细节。
app.use((err, req, res, next) => {
  console.error(err && err.stack ? err.stack : err);
  // 请求体 JSON 解析失败等客户端错误，返回 400
  if (err && (err.type === 'entity.parse.failed' || err.status === 400)) {
    return res.status(400).json({ success: false, message: '请求格式不正确' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ success: false, message: '请求体过大' });
  }
  res.status(500).json({ success: false, message: '服务器内部错误' });
});

// ---------- 启动 ----------
const { db, testDbConnection } = require('./db/index');
const { ensureAdminPassword } = require('./utils/adminInit');
testDbConnection();
// 首次启动：清除出厂默认管理员口令，改为随机强口令并打印到日志
ensureAdminPassword(db);
// 提前备好首页各分类，访客打开不用等采集源
require('./utils/source').startWarm(db);
// 给每个用户一个随机 UID
require('./utils/uid').startUid();
// 长期没有播放记录的账号自动封禁
require('./utils/activity').startActivity();
// 自有资源：夸克账号和影片
require('./utils/own').startOwn();
// 求片
require('./utils/wish').startWish();
// 片名目录，模糊搜索用
require('./utils/titles').startTitles();

server.listen(PORT, () => {
  console.log(`
                    _ooOoo_
                   o8888888o
                   88" . "88
                   (| -_- |)
                   O\\  =  /O
                ____/\`---'\\____
             .'  \\\\|     |//  \`.
            /  \\\\|||  :  |||//  \\
           /  _||||| -:- |||||-  \\
           |   | \\\\\\  -  /// |   |
           | \\_|  ''\\---/''  |   |
            \\  .-\\__  \`-\`  ___/-. /
          ___\\\`. /--.--\\  \`. ___\`. .'
       ."" '<  \`.___\\_<|>_/___.'  >'"".
      | | :  \`- \\\`.;\`\\ _ /\`;.\`/ - \` : | |
      \\  \\ \`-.   \\_ __\\ /__ _/   .-\` /  /
 ======\`-.____\`-.___\\_____/___.-\`____.-'======
                   \`=---='
  `);
  console.log('                 后端启动成功，运行在 ' + PORT + ' 端口');
});

module.exports = app;
