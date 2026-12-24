import test from 'node:test';
import assert from 'node:assert/strict';
import { createChksz, publicUrl, withChksz } from '../server/chksz.js';

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const own = { search: async () => [], playUrl: async () => 'https://own.qq.com/a.m4a', lyric: async () => 'x' };

test('按编号取播放地址，320k 没有就降到 128k', async () => {
  const asked = [];
  const ck = createChksz('KEY1', async (u) => { const p = new URL(u).searchParams; asked.push([p.get('mid'), p.get('size'), p.get('apikey')]); return reply(p.get('size') === '320k' ? { code: 200, url: '' } : { code: 200, url: 'http://a.qq.com/x.mp3' }); });
  assert.equal(await ck.playUrl('M1'), 'http://a.qq.com/x.mp3');
  assert.deepEqual(asked, [['M1', '320k', 'KEY1'], ['M1', '128k', 'KEY1']]);
});
test('密钥失效时说清原因、不重复请求，也不泄露密钥', async () => {
  let n = 0;
  const ck = createChksz('KEY1', async () => { n++; return reply({ code: 401, msg: 'KEY1' }, 401); });
  await assert.rejects(ck.playUrl('M1'), (e) => /密钥无效/.test(e.message) && !e.message.includes('KEY1'));
  assert.equal(n, 1);
  await assert.rejects(createChksz('KEY1', async (u) => { throw new Error(u); }).playUrl('M1'), (e) => /暂时故障/.test(e.message) && !e.message.includes('KEY1'));
});
const wy = { code: 200, data: { songs: [
  { id: 1, name: '稻香', artists: '翻唱', duration: 223000 }, { id: 2, name: '稻香', artists: '周杰伦', duration: 90000 },
  { id: 3, name: '稻香', artists: '周杰伦/某人', album: '魔杰座', duration: 223400, picUrl: 'http://p1.music.126.net/a==/3.jpg' }] } };
const world = (log = []) => async (u) => {
  const x = new URL(u); log.push(x.pathname);
  if (x.pathname.endsWith('qq_music')) return reply({ code: 503 }, 503);
  if (x.pathname.endsWith('163_search')) return reply(wy);
  if (x.pathname.endsWith('163_lyric')) return reply({ code: 200, data: { lrc: '[00:01.00]一' } });
  return reply({ code: 200, data: { url: `https://m.music.126.net/${x.searchParams.get('id')}.mp3` } });
};
const broken = { ...own, search: async () => { throw new Error('x'); }, playUrl: async () => { throw new Error('需要登录'); } };
test('QQ 线路故障：先用 QQ 账号，再找网易云同一首，不放成翻唱', async () => {
  assert.equal(await withChksz(own, 'K', world()).playUrl('M1'), 'https://own.qq.com/a.m4a');
  const log = [], s = withChksz(broken, 'K', world(log));
  assert.equal(await s.playUrl('M1', '', '', { name: '稻香', artist: '周杰伦', dur: 223 }), 'https://m.music.126.net/3.mp3');
  await s.playUrl('M1', '', '', { name: '稻香', artist: '周杰伦', dur: 223 });
  await assert.rejects(s.playUrl('M1', '', '', { name: '晴天', artist: '周杰伦', dur: 223 }), /ChKSz/);
  assert.equal(log.filter((p) => p.endsWith('qq_music')).length, 2); // 连续两次故障后歇一分钟，不反复请求
});
test('QQ 搜不了就搜网易云，播放、歌词、封面都能用', async () => {
  const s = withChksz(broken, 'K', world()), list = await s.search('稻香');
  assert.deepEqual([list.length, list[2].mid, list[2].artist, list[2].dur], [3, 'wy_3', '周杰伦 / 某人', 223]);
  assert.equal(await s.playUrl('wy_3'), 'https://m.music.126.net/3.mp3');
  assert.equal(await s.lyric('wy_3'), '[00:01.00]一');
  assert.equal(await s.picture('album', 'wy_3', 300), 'https://p1.music.126.net/a==/3.jpg?param=300y300');
  assert.equal(withChksz(own, ''), own);
});
test('不接受内网地址', () => {
  for (const u of ['http://127.0.0.1/a', 'http://localhost/a', 'http://10.0.0.1/', 'http://169.254.169.254/', 'http://[::1]/', 'file:///etc/passwd', 'http://player/', '', null]) assert.equal(publicUrl(u), '', String(u));
  assert.ok(publicUrl('https://ws.stream.qqmusic.qq.com/a.mp3'));
});
