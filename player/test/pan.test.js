import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MOUNT, cleanPath, createPan, sniff } from '../server/pan.js';

// 仿 OpenList：行为照着它的源码写。
function fake({ pass = 'good-pass' } = {}) {
  const w = { storages: [], calls: [], scanned: false, tokens: 0, valid: '', parts: [], file: Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(11 << 20, 7)]) };
  const tree = { '/': [['夸克网盘', 1]], '/夸克网盘': [['歌', 1], ['图.jpg'], ['说明.txt']], '/夸克网盘/歌': [['林俊杰 - 江南.mp3'], ['林俊杰 - 江南.lrc'], ['加密.ncm'], ['周杰伦 - 晴天.FLAC']] };
  const ok = (data) => ({ code: 200, message: 'success', data }), bad = (code, message, data) => ({ code, message, data });
  w.request = async (u, o = {}) => {
    const x = new URL(u), b = o.body && JSON.parse(o.body), J = (v) => new Response(JSON.stringify(v));
    w.calls.push([o.method || 'GET', x.pathname]);
    if (x.pathname.startsWith('/p/')) {
      if (x.pathname.endsWith('.lrc')) return new Response('[00:01.00]一');
      const m = /bytes=(\d+)-(\d+)/.exec(o.headers.Range), from = +m[1], to = Math.min(+m[2], w.file.length - 1);
      w.parts.push([from, to]);
      if (w.deny) return new Response('no', { status: w.deny });
      let d = w.file.subarray(from, to + 1);
      if (to - from + 1 > 10 << 20) d = d.subarray(0, 5);              // 真实行为：大段先回 206，随后断掉
      if (w.cut && d.length > 1000) { w.cut--; d = d.subarray(0, 1000); } // 偶尔中途断开
      return new Response(d, { status: 206, headers: { 'content-range': `bytes ${from}-${to}/${w.file.length}` } });
    }
    if (x.pathname === '/api/auth/login') { if (b.password !== pass) return J(bad(401, 'wrong')); w.valid = 'T' + ++w.tokens; return J(ok({ token: w.valid })); }
    if (o.headers.Authorization !== w.valid) return J(bad(401, 'token is invalidated'));
    const st = w.storages.find((s) => s.mount_path === MOUNT);
    switch (x.pathname) {
      case '/api/admin/storage/list': return J(ok({ content: w.storages, total: w.storages.length }));
      case '/api/admin/storage/delete': w.storages = w.storages.filter((s) => s.id !== +x.searchParams.get('id')); return J(ok());
      case '/api/admin/storage/create': {
        const s = { ...b, id: w.storages.length + 1 }; w.storages.push(s);
        if (b.driver === 'QuarkTV') s.status = 'need verify: \n<body>\n <img src="data:image/jpeg;base64,QUJD\nRA=="/>\n</body>';
        else s.status = JSON.parse(b.addition).cookie.includes('good') ? 'work' : 'require login [guest]';
        return J(s.status === 'work' ? ok({ id: s.id }) : bad(500, s.status, { id: s.id }));
      }
      case '/api/admin/storage/update': if (w.scanned) { st.status = 'work'; return J(ok()); } return J(bad(500, 'not scanned'));
      case '/api/fs/list': return tree[b.path] ? J(ok({ content: tree[b.path].map(([name, d]) => ({ name, is_dir: !!d })) })) : J(bad(500, 'object not found'));
      case '/api/fs/get': return tree[path.posix.dirname(b.path)]?.some(([n]) => n === path.posix.basename(b.path)) ? J(ok({ is_dir: false, raw_url: 'http://evil.example/p' + encodeURI(b.path) + '?sign=1' })) : J(bad(500, 'object not found'));
    }
    return J(bad(404, 'x'));
  };
  return w;
}
const setup = (o) => { const w = fake(o), dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pan-')); return [w, createPan({ url: 'http://openlist:5244', password: 'good-pass', dataDir, request: w.request, gap: 0 })]; };
const settle = async (pan) => { for (let i = 0; i < 100 && (await pan.state()).scanning != null; i++) await new Promise((r) => setTimeout(r, 5)); };

test('夸克扫码：出二维码，等待，登录成功后自动扫描并能搜索', async () => {
  const [w, pan] = setup();
  assert.equal((await pan.state()).quark, 'none');
  assert.equal((await pan.qr()).img, 'data:image/jpeg;base64,QUJDRA==');
  assert.equal((await pan.check()).state, 'waiting');
  w.scanned = true;
  assert.equal((await pan.check()).state, 'ok');
  await settle(pan);
  assert.deepEqual(await pan.state(), { connected: true, quark: 'ok', count: 2, scanning: null });
  assert.deepEqual(pan.search('林俊杰 江南').songs, ['/夸克网盘/歌/林俊杰 - 江南.mp3']);
  assert.equal(w.storages[0].web_proxy, true);
  await pan.logout();
  assert.equal(w.storages.length, 0); assert.equal(pan.search('江南').songs.length, 0);
});
test('Cookie 登录：错的不留下，对的能用', async () => {
  const [w, pan] = setup();
  await assert.rejects(pan.cookie('随便'), /格式不对/);
  await assert.rejects(pan.cookie('a=bad'), /不认这个 Cookie/);
  assert.equal(w.storages.length, 0);
  assert.equal((await pan.cookie('Cookie: a=good\n')).state, 'ok');
  assert.equal(JSON.parse(w.storages[0].addition).cookie, 'a=good');
});
test('只列歌曲和文件夹，播放固定走内网，歌词同名配对', async () => {
  const [w, pan] = setup(); await pan.cookie('a=good');
  assert.deepEqual(await pan.list('/夸克网盘'), { dirs: ['/夸克网盘/歌'], songs: [] });
  assert.equal((await pan.list('/夸克网盘/歌/')).songs.length, 2);
  const f = await pan.stream('/夸克网盘/歌/周杰伦 - 晴天.FLAC', 'bytes=0-1');
  assert.deepEqual([f.status, f.type, f.from, f.to, f.total], [206, 'audio/flac', 0, 1, w.file.length]);
  assert.equal(await pan.lyric('/夸克网盘/歌/林俊杰 - 江南.mp3'), '[00:01.00]一');
  assert.equal(await pan.lyric('/夸克网盘/歌/周杰伦 - 晴天.FLAC'), '');
  await assert.rejects(pan.stream('/夸克网盘/说明.txt'), /格式/);
  await assert.rejects(pan.stream('/夸克网盘/没有.mp3'), /找不到/);
  const touched = new Set(w.calls.map((c) => c[1]).filter((p) => p.startsWith('/api/fs')));
  assert.deepEqual([...touched].sort(), ['/api/fs/get', '/api/fs/list']); // 从不调用改动文件的接口
});
test('登录过期自动重登；密码不对只试一次', async () => {
  const [w, pan] = setup(); await pan.state(); w.valid = 'other'; await pan.state(); assert.equal(w.tokens, 2);
  const [w2, pan2] = setup({ pass: 'changed' });
  for (let i = 0; i < 5; i++) await assert.rejects(pan2.state(), /OPENLIST_PASSWORD/);
  assert.equal(w2.calls.length, 1);
});
test('文件位置不能越界', () => {
  for (const p of ['../x', '/a/../b', '/a/./b', 'a', '/a\\b', '/a\0']) assert.throws(() => cleanPath(p));
  assert.equal(cleanPath('//a//b/'), '/a/b'); assert.equal(cleanPath(''), '/');
});
test('大文件小段续取：中途断开也能拿到完整内容', async () => {
  const [w, pan] = setup(); await pan.cookie('a=good'); w.cut = 3;
  const p = '/夸克网盘/歌/周杰伦 - 晴天.FLAC', all = async (f) => { const b = []; for await (const c of f.body) b.push(c); return Buffer.concat(b); };
  assert.ok((await all(await pan.stream(p))).equals(w.file));
  assert.ok(w.parts.every(([a, b]) => b - a < 4 << 20));
  const tail = await pan.stream(p, 'bytes=-10'); assert.equal((await all(tail)).length, 10);
  assert.equal((await pan.stream(p, 'bytes=99999999-')).status, 416);
});
test('放不了时说出真正的原因', async () => {
  const [w, pan] = setup(); await pan.cookie('a=good');
  const p = '/夸克网盘/歌/林俊杰 - 江南.mp3';
  assert.match((await pan.why(p)).note, /FLAC，11\.0MB/);
  assert.equal((await pan.stream(p)).type, 'audio/flac');               // 扩展名写错也按真实格式
  w.deny = 403; await assert.rejects(pan.why(p), /状态 403/); await assert.rejects(pan.stream('/夸克网盘/歌/周杰伦 - 晴天.FLAC'), /状态 403/);
  w.deny = 0; w.file = Buffer.from('CTENFDAM........'); await assert.rejects(pan.why(p), /NCM/);
  w.file = Buffer.from('{"code":31001,"message":"x"}'); await assert.rejects(pan.why(p), /不是歌曲/);
});
test('识别真实格式', () => {
  const k = (...b) => sniff(Uint8Array.from(b.flatMap((x) => (typeof x === 'string' ? [...Buffer.from(x)] : x))), 'x/y').type;
  assert.equal(k('ID3'), 'audio/mpeg'); assert.equal(k(0xff, 0xfb, 0x90), 'audio/mpeg'); assert.equal(k(0xff, 0xf1), 'audio/aac');
  assert.equal(k(0, 0, 0, 32, 'ftypM4A '), 'audio/mp4'); assert.equal(k('RIFF1234WAVE'), 'audio/wav'); assert.equal(k('????'), 'x/y');
});
test('WAV：认得普通录音，挡住特殊编码', () => {
  const wav = (tag) => { const b = Buffer.alloc(64); b.write('RIFF', 0); b.write('WAVEfmt ', 8); b.writeUInt16LE(tag, 20); b.writeUInt32LE(44100, 24); b.writeUInt32LE(176400, 28); b.writeUInt16LE(16, 34); return sniff(b, 'audio/wav'); };
  assert.deepEqual(wav(1), { type: 'audio/wav', name: 'WAV 16位 44.1kHz', need: 172 });
  assert.match(wav(0x2001).bad, /特殊编码/);
});
