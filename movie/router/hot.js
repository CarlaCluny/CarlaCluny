/**
 * 站点信息 / 热门影视 / 反馈模块
 */
const express = require("express");
const jwt = require("jsonwebtoken");
const router = express.Router();
const { safeRequest } = require("../utils/urlGuard");
const { getList, hotUrl } = require("../utils/source");
const { sanitizeVod } = require("../utils/sanitize");
const { toCards } = require("../utils/cards");
const { encodeResp, readSiteInfo, toPublic } = require("../utils/siteInfo");
const { isVipSource, lockVod } = require("../utils/vip");
const own = require("../utils/own");
const { JWT_SECRET: ADMIN_JWT_SECRET } = require("../middleware/adminAuth");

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

// ---------- 站点信息 ----------
router.get("/web", async (req, res) => {
  try {
    const info = await readSiteInfo();
    if (!info) {
      return res.send(encodeResp({ code: 404, data: {}, message: "站点信息未配置" }));
    }
    const { title } = (await own.shown()) || {};
    res.send(encodeResp({ code: 200, data: isAdminRequest(req) ? info : { ...toPublic(info), own_title: title }, message: "获取成功" }));
  } catch (e) {
    res.send(encodeResp({ code: 500, data: {}, message: "获取站点信息失败" }));
  }
});

// ---------- 热门影视列表 ----------
router.post("/hot", async (req, res) => {
  const { type, page = 1, api_url, brief } = req.body || {}; // brief：只要卡片上的几项
  if (!api_url) return res.json({ success: false, message: "缺少接口地址" });
  try {
    const { list, total, pagecount, msg } = own.isOwn(api_url)
      ? await own.list({ page })
      : await getList(String(api_url), hotUrl(String(api_url), type, page));
    if (!list.length && msg) console.error('[hot] 采集源没有返回数据:', msg);
    const counts = { total: Number(total) || 0, pagecount: Number(pagecount) || 0 };
    if (brief) return res.json({ success: true, data: toCards(list), ...counts });
    const vipOnly = await isVipSource(api_url);
    const data = list.map((v) => {
      const vodId = v.vod_id !== undefined ? v.vod_id : v.id;
      return sanitizeVod({ ...(vipOnly ? lockVod(v) : v), id: vodId, vod_id: vodId });
    });
    // 总页数、总数原样带给前端做翻页；采集源没给时为 0，由前端兜底
    res.json({ success: true, data, ...counts });
  } catch (e) {
    console.error('[hot] 读取列表失败:', e.message);
    res.json({ success: false, message: "采集源响应太慢，请稍后再试" });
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
