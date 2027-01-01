/**
 * 发邀请函邮件
 * ------------------------------------------------------------
 * 发件邮箱写在服务器 .env，不进数据库和后台页面：
 *   SMTP_USER  发件邮箱
 *   SMTP_PASS  授权码（QQ、163、Gmail 都不是登录密码，要在邮箱设置里单独生成）
 *   SMTP_HOST  可不填，默认 smtp.邮箱域名（QQ、163、126、Gmail 都适用）
 *   SMTP_PORT  可不填，默认 465。云服务器一般封了 25，不要用
 */
const settings = () => {
  const user = (process.env.SMTP_USER || '').trim();
  return {
    user,
    pass: (process.env.SMTP_PASS || '').trim(),
    host: (process.env.SMTP_HOST || '').trim() || 'smtp.' + user.split('@')[1],
    port: Number(process.env.SMTP_PORT) || 465
  };
};

/** 发件邮箱；没配好时为空 */
function sender() {
  const { user, pass } = settings();
  return pass && user.includes('@') ? user : '';
}

/** 连接池，用完要 close。全程加密：465 直接 TLS，其他端口必须能升级到 TLS */
function open() {
  const { user, pass, host, port } = settings();
  return require('nodemailer').createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    pool: true,
    maxConnections: 2,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000
  });
}

/** 把发信错误换成站长看得懂的话 */
function explain(e) {
  const { host, port } = settings();
  if (e.code === 'MODULE_NOT_FOUND') return '缺少发信组件，请在程序目录执行 npm install 后重启';
  if (e.code === 'EAUTH') return '发件邮箱登录失败：检查 .env 里的 SMTP_USER 和 SMTP_PASS，QQ、163 要填授权码，不是登录密码';
  if (e.code === 'EENVELOPE') return '邮件服务器拒绝了这个收件地址';
  if (['ECONNECTION', 'ETIMEDOUT', 'EDNS', 'ESOCKET', 'ETLS'].includes(e.code)) {
    return `连不上邮件服务器 ${host}:${port}，检查地址是否正确、服务器有没有放行这个端口`;
  }
  return '邮件服务器没有接收，可能是发得太多被限制，稍后再试';
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function sendInvite(transport, { to, link, title }) {
  const t = escapeHtml(title);
  const url = escapeHtml(link);
  return transport.sendMail({
    from: { name: title, address: settings().user },
    to,
    subject: `邀请你加入${title}`,
    text: `你好：\n\n邀请你加入${title}。点开下面的链接，设一个用户名和密码就能注册，注册后可以永久观看全部影片。\n\n${link}\n\n这个链接只能注册一个账号，请不要转发。如果你不认识发件人，忽略这封邮件即可。`,
    html: `<div style="max-width:480px;margin:0 auto;padding:32px 24px;font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;color:#1f2329;line-height:1.7">
<h2 style="margin:0 0 12px;font-size:22px">邀请你加入${t}</h2>
<p style="margin:0 0 24px;font-size:15px">点下面的按钮，设一个用户名和密码就能注册。注册后可以永久观看全部影片。</p>
<p style="margin:0 0 24px"><a href="${url}" style="display:inline-block;padding:12px 32px;border-radius:24px;background:#f9b233;color:#1f2329;font-size:16px;font-weight:700;text-decoration:none">接受邀请并注册</a></p>
<p style="margin:0 0 24px;font-size:13px;color:#646a73">按钮点不开，就把这个地址复制到浏览器打开：<br><a href="${url}" style="color:#646a73;word-break:break-all">${url}</a></p>
<p style="margin:0;font-size:12px;color:#8f959e">这个链接只能注册一个账号，请不要转发。如果你不认识发件人，忽略这封邮件即可。</p>
</div>`
  });
}

module.exports = { sender, open, explain, sendInvite };
