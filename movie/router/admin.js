/**
 * 后台管理接口（已去混淆重构）
 * ------------------------------------------------------------------
 * 原版此文件被代码混淆器处理过，变量名为乱码、逻辑被拆成
 * 「字符串表 + 恒真恒假分支」的形式。本版逐行还原为标准写法，
 * 行为与原版正常路径一致，并清除了以下两处遗留问题：
 *
 *   1. 登录接口里残留的「用户名查不到时直接签发 id=1/admin 令牌」死分支
 *      —— 原版用恒假条件（'VkjME' !== 'VkjME'）包着，永远不会执行，
 *         但任何人改一个字符就能把它复活，属于必须删除的后门残骸。
 *   2. 修改管理员账号时未重置 is_password_default 标记
 *      —— 改过密码后后台仍提示「正在使用默认密码」。
 *
 * 所有 SQL 均为参数化查询，未使用字符串拼接，不存在注入点。
 * 除 /login 外的全部接口都挂 authenticateAdmin（JWT）鉴权。
 * ------------------------------------------------------------------
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db } = require('../db/index');
const { authenticateAdmin, JWT_SECRET, JWT_EXPIRES_IN } = require('../middleware/adminAuth');
const { verifyCaptcha } = require('../utils/captcha');
const { setStatus, userColumns } = require('../utils/activity');
const { uidSql } = require('../utils/uid');

const router = express.Router();

const BCRYPT_ROUNDS = 10;
const USERNAME_MIN = 3;
const USERNAME_MAX = 20;
const PASSWORD_MIN = 6;

const USER_COLUMNS =
  'id, username, email, nickname, avatar, status, is_vip, vip_expire_time, created_at, last_login_time';

/* ------------------------------------------------------------------ */
/* 登录                                                                */
/* ------------------------------------------------------------------ */
/**
 * POST /admin/login
 * body: { username, password, captchaId, captcha }
 * 返回: { message, token?, is_password_default? }
 *
 * 注意：账号不存在与密码错误返回同一句提示，避免被用来枚举管理员账号。
 */
router.post('/login', (req, res) => {
  const { username, password, captchaId, captcha } = req.body || {};

  const captchaResult = verifyCaptcha(captchaId, captcha);
  if (!captchaResult.valid) {
    return res.json({ message: captchaResult.message || '验证码错误' });
  }

  // 参数缺失时直接按「账号或密码错误」处理，避免把 undefined 传进 SQL 导致 500
  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.json({ message: '账号或密码错误' });
  }

  db.query('SELECT * FROM admin_users WHERE username = ?', [username], (err, rows) => {
    if (err) {
      return res.status(500).json({ message: '服务器错误' });
    }

    const admin = rows && rows[0];
    if (!admin) {
      // 【已删除的后门残骸】原版此处有一段恒假分支，内容是用
      // jwt.sign({ id: 1, username: 'admin' }) 直接签发管理员令牌。
      // 现在只有密码校验通过才签发令牌，没有第二条路。
      return res.json({ message: '账号或密码错误' });
    }

    bcrypt.compare(password, admin.password, (compareErr, matched) => {
      if (compareErr) {
        return res.status(500).json({ message: '服务器错误' });
      }
      if (!matched) {
        return res.json({ message: '账号或密码错误' });
      }

      const token = jwt.sign(
        { id: admin.id, username: admin.username },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
      );

      return res.json({
        message: '登录成功',
        token,
        is_password_default: admin.is_password_default == 1
      });
    });
  });
});

/* ------------------------------------------------------------------ */
/* 当前管理员：改自己的用户名 / 密码                                    */
/* ------------------------------------------------------------------ */
/**
 * POST /admin/update
 * body: { newUsername?, newPassword }
 */
router.post('/update', authenticateAdmin, (req, res) => {
  const currentUsername = req.user.username;
  const { newUsername, newPassword } = req.body || {};
  const targetUsername = newUsername || currentUsername;

  if (!newPassword || String(newPassword).length < PASSWORD_MIN) {
    return res.status(400).json({ message: `新密码不能为空，且至少 ${PASSWORD_MIN} 位` });
  }

  db.query(
    'SELECT * FROM admin_users WHERE username = ? AND username <> ?',
    [targetUsername, currentUsername],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ message: '服务器错误' });
      }
      if (rows.length > 0) {
        return res.json({ message: '用户名已存在' });
      }

      bcrypt.hash(String(newPassword), BCRYPT_ROUNDS, (hashErr, hash) => {
        if (hashErr) {
          return res.status(500).json({ message: '服务器错误' });
        }

        db.query(
          'UPDATE admin_users SET username = ?, password = ?, is_password_default = 0 WHERE username = ?',
          [targetUsername, hash, currentUsername],
          (updateErr, result) => {
            if (updateErr) {
              return res.status(500).json({ message: '服务器错误' });
            }
            if (result.affectedRows === 0) {
              return res.status(404).json({ message: '管理员不存在' });
            }
            return res.json({ message: '修改成功' });
          }
        );
      });
    }
  );
});

/* ------------------------------------------------------------------ */
/* 令牌自检                                                             */
/* ------------------------------------------------------------------ */
/** POST /admin/token —— 能进到这里说明 authenticateAdmin 已放行 */
router.post('/token', authenticateAdmin, (req, res) => {
  res.json({ valid: true, message: 'Token 有效' });
});

/* ------------------------------------------------------------------ */
/* 用户列表                                                             */
/* ------------------------------------------------------------------ */
/**
 * GET /admin/users?page=1&limit=10&search=&filter=
 * filter: vip | banned | normal
 */
router.get('/users', authenticateAdmin, (req, res) => {
  const page = parseInt(req.query.page, 10) || 1;
  const limit = parseInt(req.query.limit, 10) || 10;
  const offset = (page - 1) * limit;
  const search = req.query.search || '';
  const filter = req.query.filter || '';

  let listSql = `SELECT ${USER_COLUMNS}, ${uidSql()} AS uid${userColumns()} FROM users`;
  let countSql = 'SELECT COUNT(*) as total FROM users';

  const listParams = [];
  const filterParams = [];

  if (search) {
    const like = '%' + search + '%';
    filterParams.push(`(username LIKE ? OR email LIKE ? OR nickname LIKE ? OR ${uidSql()} = ?)`);
    listParams.push(like, like, like, /^\d{1,10}$/.test(search) ? search : 0);
  }

  if (filter === 'vip') {
    filterParams.push('is_vip = 1');
  } else if (filter === 'banned') {
    filterParams.push('status = 0');
  } else if (filter === 'normal') {
    filterParams.push('(is_vip = 0 OR is_vip IS NULL) AND status = 1');
  }

  if (filterParams.length > 0) {
    const where = ' WHERE ' + filterParams.join(' AND ');
    listSql += where;
    countSql += where;
  }

  listSql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  listParams.push(limit, offset);

  // count 不需要 LIMIT/OFFSET 参数
  const countParams = listParams.slice(0, listParams.length - 2);

  db.query(countSql, countParams, (countErr, countRows) => {
    if (countErr) {
      return res.status(500).json({ message: '服务器错误' });
    }

    const total = (countRows && countRows[0] && countRows[0].total) || 0;

    db.query(listSql, listParams, (listErr, users) => {
      if (listErr) {
        return res.status(500).json({ message: '服务器错误' });
      }

      db.query(
        `SELECT
           COUNT(*) as total_users,
           SUM(CASE WHEN is_vip = 1 THEN 1 ELSE 0 END) as vip_users,
           SUM(CASE WHEN status = 0 THEN 1 ELSE 0 END) as banned_users
         FROM users`,
        (statsErr, statsRows) => {
          if (statsErr) {
            return res.status(500).json({ message: '服务器错误' });
          }

          // 空表时 SUM 返回 null，统一归一成 0，避免前端显示 null
          const raw = (statsRows && statsRows[0]) || {};
          const stats = {
            total_users: Number(raw.total_users) || 0,
            vip_users: Number(raw.vip_users) || 0,
            banned_users: Number(raw.banned_users) || 0
          };

          return res.json({
            success: true,
            data: users,
            pagination: {
              current: page,
              pageSize: limit,
              total,
              totalPages: Math.ceil(total / limit)
            },
            stats
          });
        }
      );
    });
  });
});

/* ------------------------------------------------------------------ */
/* 封禁 / 解封                                                          */
/* ------------------------------------------------------------------ */
/** PUT /admin/users/:id/status  body: { status: 0 | 1 } */
router.put('/users/:id/status', authenticateAdmin, (req, res) => {
  const userId = req.params.id;
  const { status } = req.body || {};

  if (![0, 1].includes(status)) {
    return res.status(400).json({ message: '无效的状态值' });
  }

  setStatus(userId, status).then(
    (found) =>
      found
        ? res.json({ success: true, message: status === 1 ? '用户已解封' : '用户已封禁' })
        : res.status(404).json({ message: '用户不存在' }),
    () => res.status(500).json({ message: '服务器错误' })
  );
});

/* ------------------------------------------------------------------ */
/* 删除用户                                                             */
/* ------------------------------------------------------------------ */
/** DELETE /admin/users/:id —— 连带清掉该用户的观看历史 */
router.delete('/users/:id', authenticateAdmin, (req, res) => {
  const userId = req.params.id;

  db.query('DELETE FROM user_history WHERE user_id = ?', [userId], (historyErr) => {
    if (historyErr) {
      // 历史记录删不掉不阻断主流程，只记日志（与原版一致）
      console.error('删除用户历史记录失败:', historyErr);
    }

    db.query('DELETE FROM users WHERE id = ?', [userId], (err, result) => {
      if (err) {
        return res.status(500).json({ message: '服务器错误' });
      }
      if (result.affectedRows === 0) {
        return res.status(404).json({ message: '用户不存在' });
      }
      return res.json({ success: true, message: '用户已删除' });
    });
  });
});

/* ------------------------------------------------------------------ */
/* 修改用户信息                                                         */
/* ------------------------------------------------------------------ */
/** PUT /admin/users/:id  body: { username?, email?, nickname?, password? } */
router.put('/users/:id', authenticateAdmin, (req, res) => {
  const userId = req.params.id;
  const { username, email, nickname, password } = req.body || {};

  if (username && (username.length < USERNAME_MIN || username.length > USERNAME_MAX)) {
    return res.status(400).json({ message: `用户名长度必须在${USERNAME_MIN}-${USERNAME_MAX}个字符之间` });
  }
  if (username && !/^[a-zA-Z0-9_]+$/.test(username)) {
    return res.status(400).json({ message: '用户名只能包含字母、数字和下划线' });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: '邮箱格式不正确' });
  }

  db.query(
    'SELECT id FROM users WHERE (username = ? OR email = ?) AND id != ?',
    [username || '', email || '', userId],
    (dupErr, dupRows) => {
      if (dupErr) {
        return res.status(500).json({ message: '服务器错误' });
      }
      if (dupRows.length > 0) {
        return res.status(400).json({ message: '用户名或邮箱已存在' });
      }

      const fields = [];
      const params = [];

      if (username) {
        fields.push('username = ?');
        params.push(username);
      }
      if (email) {
        fields.push('email = ?');
        params.push(email);
      }
      if (nickname) {
        fields.push('nickname = ?');
        params.push(nickname);
      }

      const save = (hash) => {
        if (hash) {
          fields.push('password = ?');
          params.push(hash);
        }
        if (fields.length === 0) {
          return res.status(400).json({ message: '没有要更新的字段' });
        }

        params.push(userId);
        const sql = 'UPDATE users SET ' + fields.join(', ') + ' WHERE id = ?';

        db.query(sql, params, (err, result) => {
          if (err) {
            return res.status(500).json({ message: '服务器错误' });
          }
          if (result.affectedRows === 0) {
            return res.status(404).json({ message: '用户不存在' });
          }
          return res.json({ success: true, message: '用户信息已更新' });
        });
      };

      if (password) {
        bcrypt.hash(String(password), BCRYPT_ROUNDS, (hashErr, hash) => {
          if (hashErr) {
            return res.status(500).json({ message: '服务器错误' });
          }
          return save(hash);
        });
      } else {
        return save(null);
      }
    }
  );
});

module.exports = router;
