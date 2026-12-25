import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { SourceError } from '../server/qq.js';

const PASS = 'test-password', SECRET = 'uin=1; qqmusic_key=SECRET';
let app, up, base, cdn, dir, cookie, calls = 0, dead = false;
const song = { id: 'qq:A1', mid: 'A1', media: '', name: '日蚀', artist: '林渡', singerMid: 'S1', album: '', albumMid: '', dur: 9 };
const qq = {
  search: async () => [song],
  playUrl: async (mid, media, c) => { calls++; if (mid === 'VIP') throw new SourceError('没有播放权限'); return `${cdn}/${dead ? 'old' : 'a'}.mp3`; },
  lyric: async () => '[00:01.00]一', picture: (k, m, s) => `${cdn}/${m === 'S1' && s === 500 ? 'ok' : 'none'}.jpg`,
  loginStart: async () => ({ img: 'data:,', ptqrtoken: 1, qrsig: 'PRIVATE' }), loginCheck: async (s) => (s.qrsig === 'PRIVATE' ? { state: 'ok', cookie: SECRET } : { state: 'expired' }),
  playlists: async () => [{ id: '7', name: '单', count: 1 }], playlist: async () => [song],
};
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok('http://127.0.0.1:' + s.address().port)));
before(async () => {
  up = http.createServer((q, s) => {
    if (q.url === '/a.mp3') {
      const m = /bytes=(\d+)-(\d+)?/.exec(q.headers.range || '');
      if (m) { const d = Buffer.from('0123456789').subarray(+m[1], m[2] ? +m[2] + 1 : 10); s.writeHead(206, { 'content-type': 'audio/mpeg', 'content-range': `bytes ${m[1]}-${+m[1] + d.length - 1}/10`, 'content-length': d.length }); return s.end(d); }
      s.writeHead(200, { 'content-type': 'audio/mpeg' }); return s.end('0123456789');
    }
    if (q.url === '/ok.jpg') { s.writeHead(200, { 'content-type': 'image/jpeg' }); return s.end('IMG'); }
    dead = false; s.writeHead(q.url === '/old.mp3' ? 403 : 404); s.end();
  });
  cdn = await listen(up);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'corona-'));
  app = createApp({ qq, password: PASS, dataDir: dir }); base = await listen(app);
});
after(() => { app.close(); up.close(); fs.rmSync(dir, { recursive: true }); });
const get = (p, h = {}) => fetch(base + p, { headers: { Cookie: cookie || '', ...h } });
const post = (p, d = {}, h = {}) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie || '', ...h }, body: JSON.stringify(d) });

test('没有密码就进不去任何接口', async () => {
  for (const p of ['me', 'search?q=a', 'stream/A1', 'pic/singer/S1', 'playlists', 'lyric/A1']) assert.equal((await fetch(`${base}/api/${p}`)).status, 401, p);
  assert.equal((await post('/api/qq/start')).status, 401);
  assert.equal((await fetch(`${base}/api/me`, { headers: { Cookie: 'corona=9999999999999.forged' } })).status, 401);
  assert.throws(() => createApp({ qq, password: '123', dataDir: dir }));
});
test('密码登录，输错太多次会锁定', async () => {
  const from = { 'X-Forwarded-For': '9.9.9.9' };
  for (let i = 0; i < 8; i++) assert.equal((await post('/api/login', { password: 'x' }, from)).status, 401);
  assert.equal((await post('/api/login', { password: PASS }, from)).status, 429);
  const r = await post('/api/login', { password: PASS }, { 'X-Forwarded-Proto': 'https' });
  assert.equal(r.status, 200);
  const c = r.headers.get('set-cookie');
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/); assert.match(c, /Secure/);
  cookie = c.split(';')[0];
  assert.equal((await get('/api/me')).status, 200);
});
test('播放：转发、拖动进度、链接过期自动换新、说明原因', async () => {
  assert.equal(await (await get('/api/stream/A1')).text(), '0123456789');
  const part = await get('/api/stream/A1', { Range: 'bytes=2-4' });
  assert.equal(part.status, 206); assert.equal(await part.text(), '234'); assert.equal(part.headers.get('content-range'), 'bytes 2-4/10');
  assert.equal(calls, 1);
  dead = true;
  assert.equal(await (await get('/api/stream/B2')).text(), '0123456789');
  const no = await get('/api/stream/VIP');
  assert.equal(no.status, 502); assert.equal((await no.json()).error, '没有播放权限');
  assert.equal((await get('/api/stream/..%2Fx')).status, 400);
});
test('海报：大图没有就换小一号', async () => {
  const r = await get('/api/pic/singer/S1'); assert.equal(await r.text(), 'IMG'); assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal((await get('/api/pic/singer/NONE')).status, 404);
  assert.equal((await get('/api/pic/other/S1')).status, 400);
});
test('QQ 登录信息只留在服务器', async () => {
  const s = await post('/api/qq/start'), txt = await s.text(); assert.ok(!txt.includes('PRIVATE'));
  const r = await (await post('/api/qq/check', { id: JSON.parse(txt).id })).text();
  assert.ok(!r.includes('SECRET')); assert.equal(JSON.parse(r).state, 'ok');
  assert.equal((await (await get('/api/me')).json()).qq, true);
  const f = path.join(dir, 'qq-login.json'); assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  assert.equal((await (await get('/api/playlists')).json()).lists.length, 1);
  await post('/api/qq/logout'); assert.equal(fs.existsSync(f), false);
});
test('本地歌曲匹配歌手', async () => {
  assert.deepEqual(await (await get('/api/match?name=日蚀&artist=林渡')).json(), { singerMid: 'S1', albumMid: '', mid: 'A1' });
  assert.deepEqual(await (await get('/api/match?name=x&artist=别人')).json(), { singerMid: '', albumMid: '', mid: '' });
});
test('静态文件不能越界读取', async () => {
  assert.equal((await fetch(base + '/')).status, 200);
  assert.equal((await fetch(base + '/fonts/300.css')).status, 200);
  for (const p of ['/..%2fserver%2fapp.js', '/%2e%2e%2fpackage.json', '/fonts/..%2f..%2f..%2fpackage.json', '/data/secret', '/%00', '/js']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.ok([400, 404, 500].includes((await fetch(base + '/%E0%A4%A')).status));
});
test('接口出错时，日志里没有 QQ 登录信息', () => {
  const code = `import * as qq from ${JSON.stringify(new URL('../server/qq.js', import.meta.url).href)};
    const c = 'uin=1; qqmusic_key=TOPSECRET; qm_keyst=TOPSECRET';
    await Promise.all([qq.playUrl('A1', '', c), qq.lyric('A1', c), qq.playlists(c), qq.playlist('1', c), qq.search('a')].map((p) => p.catch((e) => process.stdout.write(e.message))));`;
  const dead = 'http://127.0.0.1:1', r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 30000, env: { ...process.env, HTTPS_PROXY: dead, https_proxy: dead, HTTP_PROXY: dead, http_proxy: dead } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.length > 0);
  assert.ok(!(r.stdout + r.stderr).includes('TOPSECRET'));
});
test('不断换地址猜密码也会被锁定', async () => {
  const seen = [];
  for (let i = 0; i < 101; i++) seen.push((await post('/api/login', { password: 'x' }, { 'X-Forwarded-For': `8.8.${i}.1` })).status);
  assert.equal(seen[0], 401); assert.equal(seen.at(-1), 429);
  assert.equal((await get('/api/me')).status, 200); // 已登录的不受影响
});
test('搜索可以指定网易云', async () => {
  assert.equal((await get('/api/search?from=wy&q=a')).status, 503);
  qq.searchWy = async (k) => [{ ...song, id: 'wy:1', mid: 'wy_1', name: k }];
  assert.equal((await (await get('/api/search?from=wy&q=a')).json()).songs[0].id, 'wy:1');
  assert.equal((await (await get('/api/search?from=qq&q=a')).json()).songs[0].id, 'qq:A1');
});
test('没写歌手时，从文件夹名认歌手', async () => {
  const m = async (path) => (await get('/api/match?name=日蚀&path=' + encodeURIComponent(path))).json();
  assert.equal((await m('/夸克网盘/林渡 - 精选[WAV]/日蚀.wav')).artist, '林渡');
  assert.equal((await m('/夸克网盘/杂/日蚀.wav')).artist, undefined);
});
