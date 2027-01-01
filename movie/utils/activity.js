/**
 * 活跃检测：连续几天没有播放记录的账号自动封禁
 * ------------------------------------------------------------
 * 天数在 .env 的 INACTIVE_BAN_DAYS，默认 7，填 0 关闭。
 *
 * 从这几个时间里最晚的一个开始算：注册、最后一次播放、管理员解封、第一次启用这个功能。
 * 所以刚更新时不会把老用户一下全封掉，解封后也会重新算满天数。
 *
 * users 表的三列在启动时自动补上，不用手动导入：
 *   last_play_time  最后一次播放
 *   active_since    重新开始计算的时间（启用功能、解封时写入）
 *   ban_reason      inactive = 因为没有播放被自动封禁；管理员手动封禁时为空
 */
const { db } = require('../db/index');
const { addColumns, hourly } = require('./schema');

const days = parseInt(process.env.INACTIVE_BAN_DAYS, 10);
const BAN_DAYS = Number.isFinite(days) && days >= 0 ? days : 7;
const NOTE_EVERY = 10 * 60 * 1000;
const COLUMNS = {
  last_play_time: "datetime DEFAULT NULL COMMENT '最后播放时间'",
  active_since: "datetime DEFAULT NULL COMMENT '活跃天数从何时算起'",
  ban_reason: "varchar(20) DEFAULT NULL COMMENT '自动封禁原因(inactive:长期没有播放)'"
};

let ready = false; // 三列都在才启用，补不上时其他功能照常

const query = async (sql, params) => (await db.promise().query(sql, params))[0];

async function prepare() {
  if ((await addColumns('users', COLUMNS)).length) {
    // 老用户从现在开始算；最后播放时间先用云端观看记录的更新时间
    await query('UPDATE users SET active_since = NOW() WHERE active_since IS NULL');
    await query(
      'UPDATE users u JOIN user_history h ON h.user_id = u.id SET u.last_play_time = h.updated_at ' +
        "WHERE u.last_play_time IS NULL AND h.history_data <> '[]'"
    );
  }
  ready = true;
}

async function sweep() {
  // 直接在数据库里改回正常的账号，也当作解封，重新开始算
  await query("UPDATE users SET ban_reason = NULL, active_since = NOW() WHERE status = 1 AND ban_reason = 'inactive'");
  const result = await query(
    "UPDATE users SET status = 0, ban_reason = 'inactive' WHERE status = 1 AND " +
      ['created_at', 'active_since', 'last_play_time']
        .map((name) => `(${name} IS NULL OR ${name} < NOW() - INTERVAL ${BAN_DAYS} DAY)`)
        .join(' AND ')
  );
  if (result.affectedRows) console.log(`[activity] ${result.affectedRows} 个账号 ${BAN_DAYS} 天没有播放记录，已封禁`);
}

/** 启动时和之后每小时检查一次 */
function startActivity() {
  hourly('activity', async () => {
    if (!ready) await prepare();
    if (BAN_DAYS) await sweep();
  });
}

const noted = new Map(); // 用户 -> 已经记下的播放时间，看片时每分钟都会上传进度，不用每次都写库

/** 记一次播放。at 是设备上的时间（毫秒），离线看过、登录后才上传的记录用；比服务器时间晚的按现在算 */
async function recordPlay(userId, at = Date.now()) {
  const when = Math.min(at, Date.now());
  if (!ready || !(when > 0) || when - (noted.get(userId) || 0) < NOTE_EVERY) return;
  const ago = Math.floor((Date.now() - when) / 1000);
  try {
    await query(
      'UPDATE users SET last_play_time = NOW() - INTERVAL ? SECOND ' +
        'WHERE id = ? AND (last_play_time IS NULL OR last_play_time < NOW() - INTERVAL ? SECOND)',
      [ago, userId, ago]
    );
    noted.set(userId, when);
  } catch (e) {
    console.error('[activity] 播放时间没有记下:', e.message);
  }
}

/** 管理员封禁或解封，返回是否有这个用户 */
async function setStatus(userId, status) {
  const extra = ready ? `, ban_reason = NULL${status ? ', active_since = NOW()' : ''}` : '';
  return (await query(`UPDATE users SET status = ?${extra} WHERE id = ?`, [status, userId])).affectedRows > 0;
}

/** 被封禁的账号登录时看到的话 */
async function banMessage(userId) {
  const rows = ready ? await query('SELECT ban_reason FROM users WHERE id = ?', [userId]).catch(() => []) : [];
  return rows[0] && rows[0].ban_reason === 'inactive'
    ? `因${BAN_DAYS || 7}天内没有播放记录，现已被系统封禁`
    : '账户已被封禁';
}

/** 后台用户列表多查的列 */
const userColumns = () => (ready ? ", ban_reason, COALESCE(DATE_FORMAT(last_play_time, '%Y/%m/%d %H:%i'), '从未播放') AS last_play_time" : '');

module.exports = { startActivity, recordPlay, setStatus, banMessage, userColumns };
