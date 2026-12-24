import test from 'node:test';
import assert from 'node:assert/strict';
import { isCredit, lineAt, paginate, parseLrc } from '../public/js/lrc.js';
import { contrast, luminance, mainTone, palette } from '../public/js/theme.js';
import { fromFileName, parseFlac, parseId3 } from '../public/js/tags.js';
import { toSong } from '../server/qq.js';

test('歌词：多时间戳、毫秒、偏移、空行', () => {
  const r = parseLrc('[ti:歌]\n[offset:500]\n[00:10.50][01:00.123]第一句\n[00:20]第二句\n[00:30.00]\n');
  assert.equal(r.timed, true);
  assert.deepEqual(r.lines.map((l) => [+l.t.toFixed(3), l.text]), [[10, '第一句'], [19.5, '第二句'], [59.623, '第一句']]);
  assert.equal(lineAt(r.lines, 5), -1); assert.equal(lineAt(r.lines, 20), 1); assert.equal(lineAt(r.lines, 999), 2);
  assert.equal(parseLrc('没有时间\n的歌词').timed, false);
  assert.equal(parseLrc('').lines.length, 0);
});
test('歌词分页：每句恰好出现一次，不超出列数', () => {
  const lines = ['短', '这是一句非常非常长的歌词要占两列', '中等长度的一句', '尾'].map((text) => ({ text }));
  const pages = paginate(lines, 3, 10);
  assert.deepEqual(pages.flat(), [0, 1, 2, 3]);
  assert.deepEqual(pages[0], [0, 1]);
});
test('配色：任何色相下文字都清楚', () => {
  for (let h = 0; h < 360; h += 5) for (const s of [0.05, 0.3, 0.55, 0.8]) {
    const p = palette({ h, s });
    for (const k of ['ink', 'mut', 'a1', 'btn']) assert.ok(contrast(p[k], p.glow) >= 4.5, `${k} h=${h} s=${s}`);
    assert.ok(contrast(p.btn, p.bg) >= 7);
    assert.ok(luminance(p.bg) < 0.01);
  }
});
test('主色：认得出颜色，黑白图用银灰，不被肤色带跑', () => {
  const px = (parts) => parts.flatMap(([n, ...c]) => Array.from({ length: n }, () => [...c, 255]).flat());
  assert.ok(Math.abs(mainTone(px([[100, 20, 60, 200]])).h - 227) < 6);
  assert.ok(mainTone(px([[100, 128, 128, 128]])).s < 0.1);
  const red = mainTone(px([[60, 214, 168, 140], [40, 190, 20, 35]])).h;
  assert.ok(red > 340 || red < 10, String(red));
});
const enc = (s) => [...new TextEncoder().encode(s)];
const frame = (id, data) => [...enc(id), 0, 0, data.length >> 7, data.length & 127, 0, 0, ...data];
test('MP3 标签：歌名、歌手、封面、歌词', () => {
  const body = [
    ...frame('TIT2', [1, 0xff, 0xfe, ...Buffer.from('日蚀', 'utf16le')]), ...frame('TPE1', [3, ...enc('林渡')]),
    ...frame('APIC', [0, ...enc('image/png'), 0, 3, 0, 1, 2, 3, 4]), ...frame('USLT', [3, ...enc('chi'), 0, ...enc('[00:01.00]一')]),
  ];
  const t = parseId3(new Uint8Array([...enc('ID3'), 4, 0, 0, 0, 0, body.length >> 7, body.length & 127, ...body]));
  assert.equal(t.name, '日蚀'); assert.equal(t.artist, '林渡'); assert.equal(t.lrc, '[00:01.00]一');
  assert.equal(t.cover.size, 4); assert.equal(t.cover.type, 'image/png');
  const gbk = [0, 0xc8, 0xd5, 0xca, 0xb4], g = frame('TIT2', gbk);
  assert.equal(parseId3(new Uint8Array([...enc('ID3'), 3, 0, 0, 0, 0, 0, g.length, ...g])).name, '日蚀');
});
test('FLAC 标签', () => {
  const n32 = (n) => [n & 255, (n >> 8) & 255, 0, 0], c = (s) => { const b = enc(s); return [...n32(b.length), ...b]; };
  const v = [...n32(0), ...n32(2), ...c('TITLE=无岸'), ...c('artist=南屿')];
  const t = parseFlac(new Uint8Array([...enc('fLaC'), 0x84, 0, 0, v.length, ...v]));
  assert.equal(t.name, '无岸'); assert.equal(t.artist, '南屿');
});
test('文件名猜歌名', () => {
  assert.deepEqual(fromFileName('01. 林渡 - 日蚀.mp3'), { artist: '林渡', name: '日蚀' });
  assert.deepEqual(fromFileName('1989.mp3'), { artist: '', name: '1989' });
});
test('QQ 音乐新旧两种歌曲字段统一', () => {
  const a = toSong({ songmid: 'A1', songname: 'A &amp; B', singer: [{ mid: 'S', name: '甲' }, { name: '乙' }], albummid: 'L', albumname: '集', interval: 200, strMediaMid: 'M' });
  const b = toSong({ mid: 'A1', name: 'A & B', singer: [{ mid: 'S', name: '甲' }, { name: '乙' }], album: { mid: 'L', name: '集' }, interval: 200, file: { media_mid: 'M' } });
  assert.deepEqual(a, b); assert.equal(a.name, 'A & B');
  assert.equal(toSong({ mid: '../x' }), null);
});
test('歌词去掉制作信息，保留真正的歌词', () => {
  for (const s of ['混音师 : 许环良', '作词：方文山', '词：易家扬', '曲 : 林俊杰', '制作人 : 周杰伦', '词/曲：某人', 'OP：某公司', 'Mixed by: Tom', '弦乐编写：某', '录音室 : 某', '弦乐四重奏 : 陈华超/周莹', '母带处理工程师：某', 'Recording Engineer：某', '吉他：某', '未经著作权人许可，不得翻唱']) assert.ok(isCredit(s), s);
  for (const s of ['男：我爱你', '女：好', '合：一起走', '她说：再见', '我对你说：别走', '假如把犯得起的错', '有人问：为什么', '林俊杰：你好', 'Baby: I love you', '人：', '曲终人散']) assert.ok(!isCredit(s), s);
  const r = parseLrc('[00:00.00]可惜没如果 - 林俊杰\n[00:01.00]词：易家扬\n[00:02.00]混音师 : 许环良\n[00:25.00]假如把犯得起的错');
  assert.deepEqual(r.lines.map((l) => l.text), ['假如把犯得起的错']);
  assert.equal(lineAt(r.lines, 23), -1);
  assert.equal(parseLrc('[00:00]A - B\n[00:05]唱').lines.length, 2);
});
