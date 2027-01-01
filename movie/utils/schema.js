/** 升级后自动补上数据库里缺的列，不用手动导入 */
const { db } = require('../db/index');

const HOUR = 60 * 60 * 1000;

/** 给表补上缺的列，返回这次补了哪些；没有改表权限时会抛错 */
async function addColumns(table, columns) {
  const [rows] = await db
    .promise()
    .query('SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [table]);
  const have = new Set(rows.map((r) => r.name));
  const missing = Object.keys(columns).filter((name) => !have.has(name));
  if (!missing.length) return missing;
  try {
    await db.promise().query(`ALTER TABLE ${table} ` + missing.map((name) => `ADD COLUMN ${name} ${columns[name]}`).join(', '));
    console.log(`[db] 已给 ${table} 表补上 ${missing.join('、')}`);
  } catch (e) {
    if (e.code !== 'ER_DUP_FIELDNAME') throw e; // 多个进程同时启动，另一个已经补好了
  }
  return missing;
}

/** 启动时和之后每小时跑一次；出错只记日志，不影响网站 */
function hourly(label, job) {
  const run = () => job().catch((e) => console.error(`[${label}] 没有执行:`, e.message));
  run();
  setInterval(run, HOUR).unref();
}

/** 建还没有的表 */
async function createTables(tables) {
  for (const [name, columns] of Object.entries(tables)) {
    await db.promise().query(`CREATE TABLE IF NOT EXISTS ${name} (${columns}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`);
  }
}

module.exports = { addColumns, createTables, hourly };
