/**
 * 密钥读取器
 * 优先读环境变量；没有配置时自动生成一个本机专属随机密钥，写入 .secret.key（权限 600）。
 * 好处：源码里没有写死的密钥，每台机器、每次全新部署的密钥都不一样，
 *      也不会因为忘记配置而直接启动失败。想固定密钥就在 .env 里写。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY_FILE = path.join(__dirname, '..', '.secret.key');

function readOrCreateLocalKey() {
  try {
    if (fs.existsSync(KEY_FILE)) {
      const v = fs.readFileSync(KEY_FILE, 'utf8').trim();
      if (v.length >= 32) return v;
    }
  } catch (e) {
    /* 读失败就走下面重新生成 */
  }
  const v = crypto.randomBytes(48).toString('hex');
  try {
    fs.writeFileSync(KEY_FILE, v, { mode: 0o600 });
    console.log('ℹ️  已生成本机密钥文件 .secret.key（请勿提交到仓库、请勿外传）');
  } catch (e) {
    console.error('⚠️  无法写入 .secret.key，本次使用临时密钥（重启后登录态会失效）');
  }
  return v;
}

const localKey = readOrCreateLocalKey();

function get(name) {
  const v = process.env[name];
  if (v && v.trim().length >= 16) return v.trim();
  return crypto.createHash('sha256').update(name + ':' + localKey).digest('hex');
}

module.exports = {
  get,
  USER_JWT_SECRET: get('USER_JWT_SECRET'),
  ADMIN_JWT_SECRET: get('ADMIN_JWT_SECRET'),
  USER_JWT_EXPIRES_IN: process.env.USER_JWT_EXPIRES_IN || '7d',
  ADMIN_JWT_EXPIRES_IN: process.env.ADMIN_JWT_EXPIRES_IN || '3d'
};
