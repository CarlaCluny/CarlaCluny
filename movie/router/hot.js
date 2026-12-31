/**
 * 站点信息 / 热门影视 / 反馈模块
 * 响应加密格式与前端解密函数保持一致：enc_<base64>_<salt>
 */
const express = require("express");
const jwt = require("jsonwebtoken");
const router = express.Router();
const { db } = require("../db/index");
const { safeRequest } = require("../utils/urlGuard");
const { sanitizeVod } = require("../utils/sanitize");
const { isVipSource, lockVod } = require("../utils/vip");
const { JWT_SECRET: ADMIN_JWT_SECRET } = require("../middleware/adminAuth");

// 敏感字段：仅后台（持有效管理员 JWT）才下发原文，匿名访客一律剥离。
// 这两项是“访问密码/搜索密码”，原本对任何人明文下发，保护形同虚设。
const SENSITIVE_FIELDS = ["web_pw", "search_pw"];

function isAdminRequest(req) {
  const header = req.headers["authorization"];
  const token = header && header.split(" ")[1];
  if (!token) return false;
  try {
    jwt.verify(token, ADMIN_JWT_SECRET);
    return true;
  } catch (e) {
    return false;
  }
}

// ---------- 响应加密（对应前端 zA 解密） ----------
function encodeResp(obj) {
  const raw = encodeURIComponent(JSON.stringify(obj));
  let mapped = "";
  for (let i = 0; i < raw.length; i++) {
    mapped += String.fromCharCode(raw.charCodeAt(i) + (i % 5));
  }
  return "enc_" + Buffer.from(mapped, "binary").toString("base64") + "_ok";
}

function query(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

// ---------- 站点信息 ----------
router.get("/web", async (req, res) => {
  try {
    const rows = await query("SELECT * FROM web_info WHERE id = 1");
    if (!rows || !rows.length) {
      return res.send(encodeResp({ code: 404, data: {}, message: "站点信息未配置" }));
    }
    const info = { ...rows[0] };
    // 安全修复：非管理员请求剥离敏感口令字段，避免明文泄露
    if (!isAdminRequest(req)) {
      for (const f of SENSITIVE_FIELDS) delete info[f];
    }
    res.send(encodeResp({ code: 200, data: info, message: "获取成功" }));
  } catch (e) {
    res.send(encodeResp({ code: 500, data: {}, message: "获取站点信息失败" }));
  }
});

// ---------- 热门影视列表 ----------
router.post("/hot", async (req, res) => {
  const { type, page = 1, api_url } = req.body || {};
  if (!api_url) return res.json({ success: false, message: "缺少接口地址" });
  try {
    const sep = api_url.includes("?") ? "&" : "?";
    const url = `${api_url}${sep}ac=detail&t=${encodeURIComponent(type)}&pg=${encodeURIComponent(page)}`;
    const r = await safeRequest(url, { timeout: 10000 });
    const list = Array.isArray(r.data && r.data.list) ? r.data.list : [];
    if (!list.length && r.data && r.data.msg) console.error('[hot] 采集源没有返回数据:', r.data.msg);
    const vipOnly = await isVipSource(api_url);
    const data = list.map((v) => {
      const vodId = v.vod_id !== undefined ? v.vod_id : v.id;
      return sanitizeVod({ ...(vipOnly ? lockVod(v) : v), id: vodId, vod_id: vodId });
    });
    // 总页数、总数原样带给前端做翻页；采集源没给时为 0，由前端兜底
    const { total, pagecount } = r.data || {};
    res.json({ success: true, data, total: Number(total) || 0, pagecount: Number(pagecount) || 0 });
  } catch (e) {
    res.json({ success: false, message: "获取热门数据失败" });
  }
});

// ---------- 意见反馈 ----------
router.post("/feedback", async (req, res) => {
  const { title, content, api_url } = req.body || {};
  if (!title || !content) {
    return res.json({ error_code: "1", error_message: "主题和内容不能为空" });
  }
  try {
    const r = await safeRequest(api_url, {
      method: "POST",
      data: { title, content },
      timeout: 10000,
    });
    const d = r.data || {};
    if (d.error_code !== undefined) return res.json(d);
    res.json({ error_code: "0", error_message: "反馈成功" });
  } catch (e) {
    res.json({ error_code: "1", error_message: "提交失败，请稍后重试" });
  }
});

module.exports = router;
