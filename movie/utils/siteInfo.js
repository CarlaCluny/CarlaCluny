/** 站点信息：接口 /api/web 和首页 HTML 共用 */
const { db } = require('../db/index');

/** 响应编码（对应前端 decodePayload） */
function encodeResp(obj) {
  const raw = encodeURIComponent(JSON.stringify(obj));
  let mapped = '';
  for (let i = 0; i < raw.length; i++) {
    mapped += String.fromCharCode(raw.charCodeAt(i) + (i % 5));
  }
  return 'enc_' + Buffer.from(mapped, 'binary').toString('base64') + '_ok';
}

async function readSiteInfo() {
  const [rows] = await db.promise().query('SELECT * FROM web_info WHERE id = 1');
  return rows[0] || null;
}

/** 访问密码、搜索密码只给管理员，访客拿到的没有这两项 */
function toPublic(info) {
  const { web_pw, search_pw, ...rest } = info;
  return rest;
}

/** 首页配置：第一行接口地址，第二行 分类名,ID|分类名,ID → { api, types } */
function parseHome(hotDb) {
  const [api = '', cats = ''] = String(hotDb || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const types = cats.split('|').map((c) => c.split(',').map((s) => s.trim())).filter(([name, type]) => name && type).map(([, type]) => type);
  return { api, types };
}

module.exports = { encodeResp, readSiteInfo, toPublic, parseHome };
