/**
 * 首次启动的管理员口令初始化
 * ------------------------------------------------------------
 * 出厂 SQL 里的管理员带 is_password_default = 1。源码包是公开流通的，
 * 任何人都知道出厂口令，等于后台默认敞开。为此：启动时若发现仍标记为
 * 默认口令的管理员，就地生成一串随机强口令写回（bcrypt 加盐），并把它
 * 打印到服务端日志一次，同时把 is_password_default 置 0，之后不再改动。
 *
 * 这样源码里不再存在任何可直接登录的已知口令；管理员从首次启动日志里
 * 取走随机口令，登录后可在后台自行改成自己的。
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

function genPassword() {
  // 16 字节 -> base64url，去掉易混淆字符，取 20 位
  return crypto.randomBytes(16).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 20);
}

function ensureAdminPassword(db) {
  db.query('SELECT id, username FROM admin_users WHERE is_password_default = 1', (err, rows) => {
    if (err) {
      // 表还没建好等情况：不阻断启动，仅记录
      console.error('⚠️  管理员口令初始化检查失败：' + err.message);
      return;
    }
    if (!rows || rows.length === 0) return;

    rows.forEach((row) => {
      const pw = genPassword();
      bcrypt.hash(pw, 12, (hashErr, hash) => {
        if (hashErr) {
          console.error('⚠️  管理员口令初始化失败：' + hashErr.message);
          return;
        }
        db.query(
          'UPDATE admin_users SET password = ?, is_password_default = 0 WHERE id = ? AND is_password_default = 1',
          [hash, row.id],
          (updErr, result) => {
            if (updErr) {
              console.error('⚠️  管理员口令初始化写入失败：' + updErr.message);
              return;
            }
            if (result && result.affectedRows > 0) {
              console.log('\n============================================================');
              console.log('  已为管理员「' + row.username + '」生成随机初始口令：');
              console.log('      ' + pw);
              console.log('  请立即用它登录后台并修改为自己的口令。此口令只打印这一次。');
              console.log('============================================================\n');
            }
          }
        );
      });
    });
  });
}

module.exports = { ensureAdminPassword };
