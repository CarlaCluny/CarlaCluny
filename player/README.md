# 日冕音乐播放器

黑金日食风格的个人播放器。圆盘里放歌手海报，整套配色跟着海报变；左侧是搜索和列表，1 分钟没有操作就淡出。

## 部署到服务器

需要装好 Docker（`curl -fsSL https://get.docker.com | sh`）。

```bash
git clone -b claude/magical-wright-x8wwkk https://github.com/CarlaCluny/CarlaCluny.git
cd CarlaCluny/player
cp .env.example .env
nano .env                       # 填访问密码
docker compose up -d --build
```

然后打开 `http://服务器IP:8080`。云服务商的安全组要放行 8080 端口。

### 有域名（推荐）

不用 HTTPS 时，密码在网络上是明文传输的。有域名的话：

1. 把域名解析到服务器 IP，放行 80 和 443 端口。
2. `.env` 里填 `DOMAIN=你的域名`，把 `BIND` 改成 `127.0.0.1`。
3. 运行 `docker compose --profile https up -d --build`，打开 `https://你的域名`。

### 更新

```bash
git pull && docker compose up -d --build
```

用了域名的，后一条换成 `docker compose --profile https up -d --build`。

## QQ 音乐

先检测服务器能不能用：

```bash
docker compose exec player node server/check.js 周杰伦
```

在播放器的「曲库」里点「登录 QQ 音乐」，用手机 QQ 扫码。能听什么由你的账号权限决定，不做破解。

使用的是非官方接口 [qq-music-api](https://github.com/sansenjian/qq-music-api)，QQ 音乐改版后可能失效，也可能违反平台条款，请只供自己使用，建议用小号登录。登录信息只存在服务器的数据卷里。

## 本地音乐

在「曲库」点「添加本地音乐」，或把文件拖进网页。文件存在当前设备的浏览器里，不会上传。同名的 `.lrc` 歌词可以一起选。

## 快捷键

空格：播放或暂停；左右方向键：快退或快进 5 秒；`/`：搜索。

## 开发

```bash
npm ci
PLAYER_PASSWORD=至少八位的密码 npm start
npm test
```

音源只在 `server/qq.js` 里。换音源时，写一个提供同样方法的文件，在 `server/index.js` 里替换即可。
