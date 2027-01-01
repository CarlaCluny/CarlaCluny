# 影视站 v9.0.0 · 部署指南

Node + Express + MySQL 后端，Vue 3 前端（带完整源码），带邀请码注册 / 后台管理。
包里不含任何真实用户数据和现成凭据，装完就是你自己的站。

---

## 〇、包里有什么

```
movie/
├── app.js                  后端入口
├── router/                 路由：auth(用户) admin(后台) search hot web vip
├── utils/                  urlGuard(出站请求) source(采集缓存) frontend(页面发送)
├── middleware/             adminAuth 后台鉴权
├── db/                     mysql2 连接池
├── public/                 前端构建产物（直接能跑，node 会托管）
├── frontend-src/           前端 Vue3 源码（要改外观就动这里）
├── 9.0.0数据库.sql          建表 + 初始数据
├── set-categories.js       一键配置首页分类（装好后运行一次）
├── .env.example            配置模板（复制成 .env 再填）
├── 技术说明.md              这版清理/修复了什么
└── README.md               本文件
```

**注意：包里没有 `.env`，必须自己建。** 这是故意的——每套部署的密钥都应该不一样。

---

## 一、环境要求

| 项 | 版本 |
|---|---|
| Node.js | 16 以上（推荐 18 / 20 / 22） |
| MySQL | 5.7 以上（推荐 8.0） |
| 系统 | Linux（宝塔 / 裸机都行）、Windows 也能跑 |

---

## 二、建库

用 root 登录 MySQL 执行（把密码换成你自己的，记下来后面要用）：

```sql
CREATE DATABASE IF NOT EXISTS movie DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER 'movie'@'localhost' IDENTIFIED BY '换成你自己的强密码';
GRANT ALL PRIVILEGES ON movie.* TO 'movie'@'localhost';
FLUSH PRIVILEGES;
```

导入表结构：

```bash
mysql -u movie -p movie < 9.0.0数据库.sql
```

导完应该有 5 张表：`admin_users` `users` `user_history` `card_keys` `web_info`。
`users` / `card_keys` / `user_history` 都是空表，这是正常的。

---

## 三、配置 .env

```bash
cp .env.example .env
```

打开 `.env`，填数据库账号密码、两把密钥和解析 Key，其余保持默认：

```ini
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=movie
DB_PASSWORD=你刚才设的数据库密码
DB_NAME=movie
APP_PORT=3000

# 两把令牌密钥，各生成一串，别用默认、别外传
# 生成命令：openssl rand -hex 32
USER_JWT_SECRET=
ADMIN_JWT_SECRET=

USER_JWT_EXPIRES_IN=7d
ADMIN_JWT_EXPIRES_IN=3d

API_QUERY=?ac=detail
SSRF_ALLOW_HOSTS=

# 解析平台的 API Key，没有就先留空，见第六节
PARSE_API_KEY=

# 连续几天没有播放记录就自动封禁账号，默认 7，填 0 关闭，见第五节
INACTIVE_BAN_DAYS=7
```

- `SSRF_ALLOW_HOSTS` 默认留空 = 禁止后端访问任何内网地址。只有你自己在内网搭了采集源才需要填，多个用逗号分隔。
- 两把密钥**必须填**。不填也能跑（会自动生成 `.secret.key`），但填了更可控；**改密钥会让所有人重新登录**。
- `.env` 和 `.secret.key` 都不要提交到代码仓库、不要外传。

---

## 四、装依赖跑起来

```bash
npm install --omit=dev
node app.js
```

看到「数据库连接正常」+「后端启动成功」就成了。
浏览器打开 `http://服务器IP:3000` 应该能看到首页。

> 想常驻运行，用 pm2 或 systemd：
> ```bash
> npm i -g pm2
> pm2 start app.js --name movie-site
> pm2 save && pm2 startup
> ```

---

## 五、后台

```
地址：http://你的域名/console/#/adminlogin
账号：admin
密码：首次启动时自动生成，打印在后端日志里
```

**初始密码不再写死在代码里**。第一次 `node app.js` 启动时，后端会为 `admin` 生成一串随机强密码并打印到日志，形如：

```
============================================================
  已为管理员「admin」生成随机初始口令：
      xK9p2mQ7...
  请立即用它登录后台并修改为自己的口令。此口令只打印这一次。
============================================================
```

把它记下来登录，**进去第一件事就是改成自己的密码**（右上角 / 账号设置）。改完后台顶部那条「正在使用默认密码」的提示会自动消失。
> 如果没留意到日志、或想重来一次：在数据库里执行 `UPDATE admin_users SET is_password_default = 1 WHERE username = 'admin';`，重启后会重新生成并打印。

后台能干的：站点信息、轮播图、公告、广告位、采集源、用户管理、邀请码、数据统计。

### 长期不看的账号自动封禁

连续 7 天没有播放记录的账号会被自动封禁，每小时检查一次。登录时提示「因7天内没有播放记录，现已被系统封禁」，正登录着的下次打开网站会被退出并看到同样的提示。

- 天数从注册、最后一次播放、管理员解封三者中最晚的算起；第一次装上这个功能时，老用户从更新当天重新算。
- 只登录、不看片不算；没填邀请码看不了片的账号也会在 7 天后被封。
- 「用户管理」里这类账号的状态是「久未播放」，点「解封」就恢复，并重新算 7 天。自己手动封的仍显示「封禁」。
- 改天数或关闭：`.env` 里的 `INACTIVE_BAN_DAYS`，改完重启 Node。

### 用户 UID

每个用户有一个随机的 10 位 UID，在「我的」页面和后台用户列表显示，后台可以按 UID 搜索。老用户启动后自动补上。

---

## 六、配采集源（重要）

数据库里已预填一个采集源：`https://cms.xnuw.cloud/api.php/provide/vod/`。
**它按服务器 IP 授权**：先去源站的授权中心绑定你服务器的公网 IP，否则返回「IP未授权」，首页和搜索都是空的。要换别的源也在这里改。

进后台「站点设置」，需要填的一般是这几项：

| 字段 | 说明 |
|---|---|
| `search_api` | 搜索和播放用的源，每行一个：`名称,接口地址,屏蔽分类ID,需要邀请码才能看,允许试看,内置播放器,弹幕接口,解析接口`，后两列可不填。地址后面不要带 `?ac=…`，程序会自己加；要用 JSON 接口，`at/xml` 结尾的不支持 |
| `hot_db` | 首页用的源：第 1 行接口地址，第 2 行 `分类名,分类ID\|分类名,分类ID`。第 2 行可不填，不填就显示全部最新 |
| `feedback_api` | 反馈/报错接口（没有可留空） |
| `vip_switch` | 邀请码模式开关。`yes`：注册必须填邀请码，用过邀请码的账号才能看（已预设）；`no`：随便注册，谁都能看 |
| `vip_url` | 获取邀请码的链接，填了会显示在注册窗口和邀请码页（没有可留空） |

源站自己在网上找苹果 CMS（`?ac=detail` 格式）的资源站，能搜出数据就能用。
填完在后台点一下测试 / 直接去前台搜一部片验证。

**首页分类**：IP 授权后，在网站目录运行一次，会自动读取分类并写进 `hot_db`，刷新网页就生效：

```bash
node set-categories.js           # 自动挑有内容的，动漫类排前面，最多 12 个
node set-categories.js 4,1,2     # 只要这几个分类 ID，按这个顺序
node set-categories.js --dry     # 只看有哪些分类，不修改
```

**采集源慢或不稳定**：列表、搜索、详情会缓存在内存里（最多 60MB，重启清空），首页各分类每 20 分钟自动更新。
所以源站新上的片子，首页最多晚 20 分钟左右出现。源站没回应时会自动重发，看过的内容在源站断线时也能打开。

**访问速度**：首页网页里直接带上站点信息和影片，前台程序文件让浏览器存一年。文件名带指纹，更新后会自动换新，不用让用户清缓存。
nginx 照常反代到 Node 就行，不要再给 `.html` 或整个站点加缓存，否则后台改了配置前台看不到。

**播放速度**：服务器到解析平台丢包时会多开几条连接抢先，只发一次请求，不会多扣次数。
打开详情页就提前解析要看的那一集，看到一半再解析下一集，点播放、点下一集都不用等。解析的是地址，不会提前下载视频，而且会等正在播的缓冲够了才去取。
**这样会多用解析次数**：点开详情没看、看到一半没看下一集，那一次就白用了。同一集半小时内不会重复扣，提前解析每个账号每分钟最多 12 次。

**海报**：爱奇艺、腾讯、优酷、芒果、哔哩哔哩的海报自动换成它们自己的小图，原图有的一张就好几 MB。规则在 `frontend-src/src/utils/poster.js`，取不到小图时自动用原图。

**手机横屏**：安卓点「横屏播放」就是真全屏。iPhone 的 Safari 不许网页隐藏地址栏，所以有两个按钮：
「全屏」用系统播放器，没有地址栏，转动手机就是横屏；「横屏」不用转屏幕，开着竖排锁定也能用。
把网站添加到主屏幕再打开，就没有浏览器边框了（要重新登录一次）。

**邀请码**：注册必须填邀请码，一个码只能注册一个账号，用了就永久能看全部影片。
- 在后台「邀请码」页批量生成，复制发给别人；每个码被谁用了、什么时候用的，列表里都有。
- 没登录的人能浏览影片和选集，但后端不会把播放地址发给他们。
- 以前注册、还不能看的账号，登录后在「邀请码」页补填一个就行；也可以在「用户管理 → 观看权限」直接开通或取消。
- 改成邀请码之前生成、还没用过的卡密也能当邀请码，但只有原来的天数。
- 想让某个源谁都能看，把采集源里的「需要邀请码才能看」关掉。

**邮件邀请**：后台「邀请码 → 邮件邀请」，填对方邮箱就会发一封邀请函，点开里面的链接，邀请码已经填好，设个用户名和密码就注册完成。先在服务器 `.env` 里配好发件邮箱，再重启 Node：

```
SMTP_USER=你的邮箱@qq.com
SMTP_PASS=邮箱授权码
```

- 授权码在邮箱网页版的设置里开启 SMTP 服务后生成，不是登录密码。QQ、163、126、Gmail 填这两行就够；企业邮箱再加 `SMTP_HOST` 和 `SMTP_PORT`。
- 服务器要能连出 465 端口。
- 邀请函是黑底烫金样式，文字在 `mail/invite.js` 里改，改完重启 Node。
- 每个邮箱一个专属邀请码，在列表的「备注」里能看到发给了谁；想作废就把那个码删掉。

**解析接口**：预填了 `https://api.xnuw.cloud/?url=`，用来把网页播放链接换成视频直链，按次计费。
1. 在解析平台控制台创建 API Key，写进服务器 `.env`：`PARSE_API_KEY=你的KEY`，重启 Node。
2. 建议在平台上给这个 Key 绑定服务器 IP，泄露了别人也用不了。
3. **不要把 KEY 填进后台**，采集源配置所有访客都能看到（后台会拒绝保存）。

m3u8 / mp4 直链直接播放，不消耗次数。同一集半小时内重复打开会复用结果；存下的地址失效时，播放页会自动重新解析一次，从断的地方接着播。解析失败的原因看后端日志里的 `[parse]`：402 是次数用完，403 是 Key 无效或 IP 不在白名单。

已经上线的站，执行下面这句会**删掉现有的全部采集源和解析接口**，只留预填的这一个并设为需要邀请码才能看（先备份数据库）：

```sql
UPDATE web_info SET
  search_api     = '默认源,https://cms.xnuw.cloud/api.php/provide/vod/,,yes,no,yes,,默认解析,https://api.xnuw.cloud/?url=',
  hot_db         = 'https://cms.xnuw.cloud/api.php/provide/vod/',
  short          = '',
  short_search   = '',
  short_json_url = '',
  vip_switch     = 'yes'
WHERE id = 1;
```

---

## 七、前端源码怎么改

`frontend-src/` 是完整 Vue 3 + Vite 源码，改外观从这里改：

```bash
cd frontend-src
npm install
npm run dev      # 本地开发，热更新
npm run build    # 产物直接输出到上一层的 public/
```

构建会清空并重新生成 `public/`，后台和图片从 `frontend-src/public/` 带过去。要换静态文件请改 `frontend-src/public/`，别直接放进 `public/`。

改的时候注意：
- 接口路径在 `src/api/`，别动路径和返回字段，后端不用跟着改
- 站点名 / logo / 主题色在 `src/` 里搜得到，或者直接在后台「站点设置」改（部分生效）
- `vite.config.js` 里的代理只用于本地开发，上线不用管

---

## 八、反代 + HTTPS

nginx 把域名反代到 `127.0.0.1:3000`，前端静态文件由 node 托管，不用单独起服务：

```nginx
server {
    listen 80;
    server_name 你的域名;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

HTTPS 用 certbot 或宝塔面板一键签都行。

---

## 九、常见问题

**Q：启动报 `ER_ACCESS_DENIED_ERROR`**
`.env` 里的数据库账号密码和实际建的不是一套。重看第二步。

**Q：首页能开，但搜索没结果**
采集源没填、填错，或服务器 IP 没授权。看后端日志，出现「采集源没有返回数据: IP未授权…」就去源站授权中心绑定服务器 IP。`search_api` 的写法见第六节。

**Q：后台刷新变成前台首页了**
这版的 `app.js` 已经修好回落逻辑。如果你自己改过 `app.js`，注意 `/console` 前缀要优先于通配回落。

**Q：提示「这个邀请码已经被用过了」但后台显示未使用**
刷新后台看最新状态。同一个码同时提交时只有一个人成功，其他人的注册会整个撤销，可以换个码重新注册。

**Q：改了密码还是提示「正在使用默认密码」**
这版已经修了 `is_password_default` 的清理逻辑。如果还出现，直接查 `admin_users` 表把该字段置 0。

**Q：能不能多机部署 / 上云**
可以，`.env` 里换数据库地址就行。多实例记得把 `USER_JWT_SECRET` / `ADMIN_JWT_SECRET` 配成同一套，不然登录态不互通。

---

## 十、使用声明

本项目仅供学习研究与自建站点技术实践使用。
站点内容、采集源的合法性、以及运营合规性，由使用者自行负责。
