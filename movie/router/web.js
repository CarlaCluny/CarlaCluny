/**
 * 站点信息修改（已去混淆重构）
 * ------------------------------------------------------------------
 * 原版 /mdinfo、/demo1、/demo2 三个路由是同一段逻辑复制了三份，
 * 内容都是「UPDATE web_info SET ? WHERE id = 1 然后回查全表」。
 * 现统一成一个 handler，三个路径都挂上，接口行为不变。
 *
 * 安全说明：三个接口均需管理员 JWT 鉴权；SQL 使用参数化 SET ?，
 * 值由 mysql2 转义，不存在注入。需注意 body 里的任意列都会被写进
 * web_info（含 app_version 等业务字段），仅管理员可调用。
 * ------------------------------------------------------------------
 */
const express = require('express');
const { db } = require('../db/index');
const { authenticateAdmin } = require('../middleware/adminAuth');
const { PARSE_HOST, exposesParseKey } = require('../utils/parser');

const router = express.Router();

// 允许被后台修改的 web_info 列白名单（排除主键 id，杜绝任意列/主键写入）
const ALLOWED_WEB_INFO_COLUMNS = new Set([
  'web_title', 'icon_url', 'logo_url', 'web_url', 'carousel', 'web_switch', 'notice',
  'hot_list', 'search_pw', 'search_pw_text', 'search_pw_url', 'search_api',
  'play_center_ad', 'play_bottom_ad', 'home_top_ad', 'home_bottom_ad', 'search_ad',
  'feedback_api', 'hito_switch', 'hot_switch', 'hot_db', 'webuser_switch', 'app_version',
  'irf_info', 'short', 'short_search', 'short_json_url', 'web_pw', 'web_pw_text',
  'web_pw_url', 'vip_switch', 'source_name', 'vip_url', 'play_stop_ad'
]);

function updateWebInfo(req, res) {
  const body = req.body || {};
  // 只保留白名单内的列
  const data = {};
  for (const k of Object.keys(body)) {
    if (ALLOWED_WEB_INFO_COLUMNS.has(k)) data[k] = body[k];
  }
  if (Object.keys(data).length === 0) {
    return res.status(400).json({ message: '没有要修改的有效字段' });
  }
  // 站点配置会发给每个访客，计费解析的 KEY 写进来就等于公开
  if (Object.values(data).some(exposesParseKey)) {
    return res.status(400).json({
      message: `不要把 KEY 填在这里，会被访客看到。请填 https://${PARSE_HOST}/?url= ，KEY 写进服务器 .env 的 PARSE_API_KEY`
    });
  }

  db.query('UPDATE web_info SET ? WHERE id = 1', data, (err, result) => {
    if (err) {
      console.error('修改错误:', err.message);
      return res.status(500).json({ message: '内部服务器错误' });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: '未找到要修改的记录或数据未改变' });
    }

    db.query('SELECT * FROM web_info', (selectErr, rows) => {
      if (selectErr) {
        console.error('查询更新后的数据错误:', selectErr.message);
        return res.status(500).json({ message: '内部服务器错误' });
      }
      return res.json({ message: '修改成功', data: rows[0] });
    });
  });
}

router.put('/mdinfo', authenticateAdmin, updateWebInfo);
router.put('/demo1', authenticateAdmin, updateWebInfo);
router.put('/demo2', authenticateAdmin, updateWebInfo);

module.exports = router;
