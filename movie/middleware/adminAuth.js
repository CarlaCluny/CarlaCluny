/**
 * 后台管理鉴权中间件
 * 密钥来自环境变量 ADMIN_JWT_SECRET；未配置时由 utils/secrets 自动生成（源码无写死密钥）。
 */
const jwt = require('jsonwebtoken');
const { ADMIN_JWT_SECRET: JWT_SECRET, ADMIN_JWT_EXPIRES_IN: JWT_EXPIRES_IN } = require('../utils/secrets');

function authenticateAdmin(req, res, next) {
  const header = req.headers['authorization'];
  const token = header && header.split(' ')[1];
  if (!token) {
    return res.status(401).json({ success: false, message: '访问令牌缺失' });
  }
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) {
      return res.status(403).json({ success: false, message: '访问令牌无效' });
    }
    req.user = decoded;
    next();
  });
}

module.exports = { authenticateAdmin, JWT_SECRET, JWT_EXPIRES_IN };
