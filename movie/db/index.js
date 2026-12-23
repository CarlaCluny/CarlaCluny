/**
 * 数据库连接（MySQL / mysql2 连接池）
 * 所有连接参数从环境变量读取，源码内不保留任何账号密码。
 * 兼容三种用法：
 *   db.query(sql, cb)                 回调
 *   db.query(sql, params, cb)         回调（带参数）
 *   db.promise().query(sql, params)   Promise
 *   db.getConnection() / db.promise().getConnection()
 */
const mysql = require('mysql2');

const num = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: num(process.env.DB_PORT, 3306),
  user: process.env.DB_USER || 'movie',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'movie',
  connectionLimit: num(process.env.DB_CONNECTION_LIMIT, 10),
  waitForConnections: true,
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: '+08:00',
  dateStrings: true,
  multipleStatements: false
});

function testDbConnection() {
  pool.query('SELECT 1 AS ok', (err) => {
    if (err) {
      console.error('❌ 数据库连接失败：' + err.message);
      console.error('   请检查 .env 里的 DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME');
      return;
    }
    console.log('✅ 数据库连接正常');
  });
}

module.exports = { db: pool, pool, testDbConnection };
