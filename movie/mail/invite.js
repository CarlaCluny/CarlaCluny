/**
 * 邀请函邮件的样子：黑底烫金。
 * 邮箱会过滤大部分网页特效，所以烫金大字和角花是两张图（随邮件一起发，不用联网加载），
 * 站名、正文、按钮是真实文字，图片被拦时也能看、能点。样式只能写在标签里，布局用表格。
 */
const path = require('path');

const GOLD = '#c79a4b';
const PAPER = '#0d0b09';
const SERIF = "'Songti SC','STSong','Noto Serif SC','Source Han Serif SC','SimSun',serif";
const SANS = "-apple-system,'PingFang SC','Microsoft YaHei',sans-serif";

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const picture = (name, alt) =>
  `<img src="cid:invite-${name}" width="528" alt="${alt}" style="display:block;width:100%;height:auto;border:0;color:#e9c67c;font:700 36px ${SERIF};text-align:center">`;

const row = (content, style) => `<tr><td align="center" style="${style}">${content}</td></tr>`;

function invitation({ title, link }) {
  const name = escapeHtml(title);
  const url = escapeHtml(link);
  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>邀请函</title></head>
<body style="margin:0;padding:0;background:#050403">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#050403"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}" style="max-width:560px"><tr><td style="padding:10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${GOLD}"><tr><td style="padding:4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #7d602f">
${row(picture('head', '邀请函'), 'padding:0')}
${row('诚邀您加入', `padding:10px 24px 0;font:400 15px/1.6 ${SERIF};letter-spacing:4px;color:#bfa068`)}
${row(name, `padding:6px 24px 0;font:700 30px/1.4 ${SERIF};letter-spacing:2px;color:#f0d79b`)}
${row('此函专为您而备。<br>设置用户名和密码即可加入，<br>永久观看全部影片。', `padding:18px 24px 0;font:400 15px/1.9 ${SERIF};color:#d6c6a3`)}
${row(
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#d9b15f" style="border-radius:2px;background:#d9b15f linear-gradient(112deg,#b98b41,#f3d998 35%,#fff2c6 50%,#e2bd6d 65%,#b98b41)"><a href="${url}" target="_blank" style="display:inline-block;padding:14px 44px;font:700 16px/1.2 ${SERIF};letter-spacing:4px;color:#1a1206;text-decoration:none">接受邀请</a></td></tr></table>`,
    'padding:28px 24px 0'
  )}
${row('一函一人，只能注册一个账号，请勿转发', `padding:18px 24px 0;font:400 12px/1.7 ${SANS};color:#a08a5f`)}
${row(`按钮打不开时，复制下面的地址到浏览器：<br><a href="${url}" style="color:#a08a5f;word-break:break-all">${url}</a>`, `padding:20px 20px 12px;font:400 12px/1.7 ${SANS};color:#a08a5f`)}
${row(picture('foot', ''), 'padding:0')}
</table></td></tr></table></td></tr></table>
<p style="margin:16px 0 0;font:400 12px/1.6 ${SANS};color:#978660">如果您不认识发件人，忽略这封邮件即可。</p>
</td></tr></table></body></html>`;

  return {
    subject: `邀请函：诚邀您加入${title}`,
    text: `邀请函\n\n诚邀您加入${title}。\n点开下面的链接，设置用户名和密码即可加入，永久观看全部影片。\n\n${link}\n\n一函一人，只能注册一个账号，请勿转发。如果您不认识发件人，忽略这封邮件即可。`,
    html,
    attachments: ['head', 'foot'].map((n) => ({
      filename: `invite-${n}.jpg`,
      path: path.join(__dirname, `invite-${n}.jpg`),
      cid: `invite-${n}`,
      contentDisposition: 'inline'
    }))
  };
}

module.exports = { invitation };
