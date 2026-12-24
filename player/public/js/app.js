import { GOLD, applyPalette, css, palette, toneOfImage } from './theme.js';
import { lineAt, paginate, parseLrc } from './lrc.js';
import { readTags } from './tags.js';
import { dropFile, getFile, load, putFile, save } from './store.js';
import { Ring } from './ring.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement, body = document.body;
const audio = new Audio();
audio.preload = 'auto';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const IDLE = 60e3;
const MODES = [['列表循环', 'i-loop'], ['单曲循环', 'i-one'], ['随机播放', 'i-mix']];

const S = {
  queue: load('queue', []), at: load('at', 0), mode: load('mode', 0), vol: load('vol', 80),
  likes: load('likes', []), recent: load('recent', []), local: load('local', []), tones: load('tones', {}),
  from: load('from', 'qq'), lists: [], pickList: 'likes', listSongs: {}, qq: false,
  found: null, finding: false, findError: '', term: '',
};
const song = () => S.queue[S.at];
const mmss = (s) => (Number.isFinite(s) && s > 0 ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00');
const keep = () => { save('queue', S.queue); save('at', S.at); };

/* ---------- 小工具 ---------- */
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.filter((k) => k != null));
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
function icon(id) {
  const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
  u.setAttribute('href', '#' + id); s.append(u); return s;
}
const setIcon = (btn, id) => btn.querySelector('use').setAttribute('href', '#' + id);
let toastTimer;
function toast(msg) {
  $('toast').textContent = msg; $('toast').classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 3600);
}
async function api(path, data) {
  let r;
  try {
    r = await fetch('/api/' + path, data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {});
  } catch { throw new Error('连不上服务器，请检查网络'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== 'login') { showGate(); throw new Error('请重新输入访问密码'); }
  if (!r.ok) throw new Error(j.error || '服务器出错了');
  return j;
}

/* ---------- 访问密码 ---------- */
function showGate() { audio.pause(); $('app').hidden = true; $('gate').hidden = false; $('pass').focus(); }
$('gate').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('gate-msg').textContent = '';
  try { await api('login', { password: $('pass').value }); $('pass').value = ''; await enter(); }
  catch (err) { $('gate-msg').textContent = err.message; }
});
async function enter() {
  const me = await api('me');
  S.qq = me.qq;
  $('gate').hidden = true; $('app').hidden = false;
  layout(); go(location.hash.slice(1)); drawPanel(); showSong(); drawLibrary();
  if (S.qq) loadLists();
}

/* ---------- 海报和配色 ---------- */
const picOf = (s, small) => {
  const q = small ? '?s=1' : '';
  return [s?.singerMid && `/api/pic/singer/${s.singerMid}${q}`, s?.albumMid && `/api/pic/album/${s.albumMid}${q}`].filter(Boolean);
};
const toneKey = (s) => (s.cover ? s.id : s.singerMid || s.albumMid || '');
const loadImage = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function posterOf(s, small) {
  if (s.cover) {
    const f = await getFile(s.id).catch(() => null);
    if (f?.cover) { const src = URL.createObjectURL(f.cover); try { return { img: await loadImage(src), src, blob: true }; } catch { URL.revokeObjectURL(src); } }
  }
  for (const src of picOf(s, small)) { try { return { img: await loadImage(src), src }; } catch { /* 换下一张 */ } }
  return null;
}
function remember(s, img) {
  const k = toneKey(s);
  if (!S.tones[k]) {
    const keys = Object.keys(S.tones);
    if (keys.length > 600) keys.slice(0, 200).forEach((x) => delete S.tones[x]);
    S.tones[k] = toneOfImage(img); save('tones', S.tones); paintDots(k);
  }
  return S.tones[k];
}
let ringNow = palette(GOLD), ringTo = ringNow, posterTurn = 0;
const liveBlobs = [];
function setTone(t) { ringTo = palette(t); applyPalette(ringTo); document.querySelector('meta[name=theme-color]').content = css(ringTo.bg); }
function swapImage(box, src) {
  const [a, b] = box.querySelectorAll('img'), next = a.classList.contains('on') ? b : a, old = next === a ? b : a;
  if (src) { next.src = src; next.classList.add('on'); }
  old.classList.remove('on');
  if (!src) next.classList.remove('on');
}
async function showPoster(s) {
  const turn = ++posterTurn, p = s && await posterOf(s);
  if (turn !== posterTurn) { if (p?.blob) URL.revokeObjectURL(p.src); return; }
  if (p?.blob) { liveBlobs.push(p.src); while (liveBlobs.length > 3) URL.revokeObjectURL(liveBlobs.shift()); }
  swapImage($('poster'), p?.src); swapImage($('backdrop'), p?.src);
  setTone(p ? remember(s, p.img) : GOLD);
  setMedia(s, p?.blob ? null : p?.src);
}
// 列表里的小圆点：排队取小图算主色，不和播放抢网络。
const dotJobs = []; let dotBusy = false;
async function toneLater(s) {
  const k = toneKey(s);
  if (!k || S.tones[k] || dotJobs.some((x) => toneKey(x) === k)) return;
  dotJobs.push(s);
  if (dotBusy) return;
  dotBusy = true;
  while (dotJobs.length) {
    const x = dotJobs.shift(), p = await posterOf(x, true);
    if (p) { remember(x, p.img); if (p.blob) URL.revokeObjectURL(p.src); }
  }
  dotBusy = false;
}
function tintDot(dot, k) {
  const p = palette(S.tones[k] || GOLD);
  dot.style.setProperty('--c1', css(p.a1)); dot.style.setProperty('--c2', css(p.a2)); dot.style.setProperty('--c3', css(p.a3));
}
function paintDots(k) { for (const d of document.querySelectorAll('.dot')) if (d.dataset.k === k) tintDot(d, k); }
const watcher = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { watcher.unobserve(e.target); toneLater(e.target.song); } });

/* ---------- 播放 ---------- */
const ask = (s) => s.mid + '?' + new URLSearchParams({ m: s.media || '', n: s.name, a: s.artist, d: s.dur || 0 });
let blobUrl = '', failed = 0, resumeAt = 0, loadTurn = 0;
async function play(i, { from = 0, start = true } = {}) {
  const s = S.queue[i]; if (!s) return;
  S.at = i; keep(); resumeAt = from;
  const turn = ++loadTurn;
  showSong(); drawPanel(); markSongs();
  if (start) $('toggle').classList.add('wait');
  if (s.id.startsWith('local:')) {
    audio.pause();
    const f = await getFile(s.id).catch(() => null);
    if (turn !== loadTurn) return;
    if (!f?.file) { toast(`《${s.name}》的文件不在这台设备上，请重新添加`); $('toggle').classList.remove('wait'); return; }
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    audio.src = blobUrl = URL.createObjectURL(f.file);
  } else audio.src = '/api/stream/' + ask(s);
  if (start) startAudio();
}
function startAudio() {
  wireSound();
  audio.play().catch((e) => { if (e.name === 'NotAllowedError') { $('toggle').classList.remove('wait'); toast('点一下播放按钮开始'); } });
}
function toggle() {
  if (!song()) { openPanel(); $('find').focus(); return; }
  if (!audio.src) return play(S.at, { from: load('pos', 0) });
  audio.paused ? startAudio() : audio.pause();
}
function step(n, auto) {
  const L = S.queue.length; if (!L) return;
  if (auto && S.mode === 1) { audio.currentTime = 0; startAudio(); return; }
  if (S.mode === 2 && L > 1) return play((S.at + 1 + Math.floor(Math.random() * (L - 1))) % L);
  play((S.at + n + L) % L);
}
const seekTo = (p) => { if (audio.duration) { audio.currentTime = p * audio.duration; tick(); } };

audio.addEventListener('loadedmetadata', () => {
  const s = song();
  if (resumeAt && resumeAt < audio.duration - 5) audio.currentTime = resumeAt;
  resumeAt = 0;
  if (s && !s.dur && Number.isFinite(audio.duration)) { s.dur = Math.round(audio.duration); keep(); drawPanel(); }
});
audio.addEventListener('playing', () => {
  failed = 0; $('toggle').classList.remove('wait');
  const s = song(); if (!s) return;
  S.recent = [s, ...S.recent.filter((x) => x.id !== s.id)].slice(0, 100); save('recent', S.recent);
  if (S.pickList === 'recent') drawLibrary();
});
audio.addEventListener('waiting', () => $('toggle').classList.add('wait'));
for (const e of ['play', 'pause']) audio.addEventListener(e, () => {
  const on = !audio.paused;
  setIcon($('toggle'), on ? 'i-pause' : 'i-play'); $('toggle').setAttribute('aria-label', on ? '暂停' : '播放');
  if (!on) { $('toggle').classList.remove('wait'); save('pos', audio.currentTime); }
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
});
addEventListener('pagehide', () => { if (audio.src && audio.readyState) save('pos', audio.currentTime); });
audio.addEventListener('ended', () => step(1, true));
audio.addEventListener('error', async () => {
  const s = song(); if (!s || !audio.src) return;
  const turn = loadTurn;
  $('toggle').classList.remove('wait');
  let why = '这个文件的格式，浏览器放不了';
  if (!s.id.startsWith('local:')) { why = '歌曲中断了'; try { await api('why/' + ask(s)); } catch (e) { why = e.message; } }
  if (turn !== loadTurn) return;
  toast(`《${s.name}》放不了：${why}`);
  // 连续三首都放不了就停下，免得一直空转。
  if (++failed < 3 && S.queue.length > 1 && S.mode !== 1) setTimeout(() => { if (turn === loadTurn) step(1); }, 2600);
});

// 电脑上光芒跟着真实声音跳动。手机上接管声音会让锁屏后停播，所以用模拟的起伏。
let ctx, analyser, freq;
const mobile = matchMedia('(pointer: coarse)').matches;
function wireSound() {
  if (mobile) return;
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new AudioContext(); analyser = ctx.createAnalyser();
    analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.72;
    ctx.createMediaElementSource(audio).connect(analyser); analyser.connect(ctx.destination);
    freq = new Uint8Array(analyser.frequencyBinCount);
  } catch { analyser = null; }
}
function setMedia(s, art) {
  if (!('mediaSession' in navigator) || !s) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: s.artist, album: s.album || '', artwork: art ? [{ src: new URL(art, location).href, sizes: '500x500' }] : [] });
}
if ('mediaSession' in navigator) {
  const on = (k, f) => { try { navigator.mediaSession.setActionHandler(k, f); } catch { /* 旧浏览器 */ } };
  on('play', startAudio); on('pause', () => audio.pause());
  on('previoustrack', () => step(-1)); on('nexttrack', () => step(1));
  on('seekto', (e) => { audio.currentTime = e.seekTime; });
}

/* ---------- 正在播放 ---------- */
let words = { timed: false, lines: [] }, pages = [], pageAt = -1, lineNow = -2, lyricTurn = 0;
function showSong() {
  const s = song();
  $('title').textContent = s?.name || '还没有歌曲';
  $('artist').textContent = s?.artist || (s ? '未知歌手' : '搜索一首，或添加本地音乐');
  document.title = s ? `${s.name} · ${s.artist}` : '日冕';
  const n = [...(s?.name || '还没有歌曲')].length;
  root.style.setProperty('--big', `min(${n <= 2 ? 120 : n <= 4 ? 76 : n <= 9 ? 56 : 42}px, ${n <= 2 ? 9 : n <= 4 ? 5.4 : 4}vw)`);
  ring.seed = s ? [...s.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 628, 7) / 100 : 0;
  drawLike(); showPoster(s); loadLyric(s); tick();
}
async function loadLyric(s) {
  const turn = ++lyricTurn;
  setWords('');
  if (!s) return;
  let lrc = '';
  if (s.id.startsWith('local:')) lrc = (await getFile(s.id).catch(() => null))?.lrc || '';
  const mid = s.mid || s.lyricMid;
  if (!lrc && mid) lrc = (await api('lyric/' + mid).catch(() => ({}))).lrc || '';
  if (turn === lyricTurn) setWords(lrc);
}
function setWords(lrc) { words = parseLrc(lrc); pageWords(); }
function pageWords() {
  const box = $('lyrics'), phone = form === 'phone';
  const size = phone ? Math.min(27, Math.max(20, innerHeight * 0.031)) : 20;
  const cap = Math.max(5, Math.floor((box.clientHeight || 400) / (size * (phone ? 1.16 : 1.14))));
  const room = phone ? innerWidth - 52 - 74 : form === 'low' ? 110 : 260, gap = phone ? 14 : 22;
  pages = paginate(words.lines, Math.max(2, Math.floor((room + gap) / (size * 1.35 + gap))), cap);
  pageAt = -1; lineNow = -2; box.replaceChildren(); $('line').textContent = '';
}
function drawWords(t) {
  if (!words.lines.length) return;
  const i = words.timed ? lineAt(words.lines, t) : -1;
  let p = words.timed ? pages.findIndex((x) => x.includes(Math.max(0, i))) : Math.min(pages.length - 1, Math.floor((audio.duration ? t / audio.duration : 0) * pages.length));
  if (p < 0) p = 0;
  const box = $('lyrics');
  if (p !== pageAt) {
    const first = pageAt < 0; pageAt = p; lineNow = -2;
    const fill = () => {
      if (pageAt !== p) return;
      box.replaceChildren(...pages[p].map((j) => el('p', { 'data-j': j, onclick: () => { if (words.timed) { audio.currentTime = words.lines[j].t; } } }, words.lines[j].text)));
      box.classList.remove('turn'); lineNow = -2;
    };
    if (first || calm.matches) fill(); else { box.classList.add('turn'); setTimeout(fill, 350); }
  }
  if (i !== lineNow) {
    lineNow = i;
    for (const q of box.children) q.classList.toggle('on', +q.dataset.j === i);
    $('line').textContent = i >= 0 ? words.lines[i].text : '';
  }
}
let lastSec = -1;
function tick() {
  const t = audio.currentTime || resumeAt || 0, d = Number.isFinite(audio.duration) && audio.duration ? audio.duration : song()?.dur || 0;
  const sec = Math.floor(t);
  if (sec !== lastSec || !t) {
    lastSec = sec;
    $('time').textContent = song() ? `${mmss(t)} / ${mmss(d)}` : '';
    if (document.activeElement !== $('seek') || !audio.paused) $('seek').value = d ? Math.round((t / d) * 1000) : 0;
    $('seek').setAttribute('aria-valuetext', `${mmss(t)}，共 ${mmss(d)}`);
    if (sec % 5 === 0 && !audio.paused) save('pos', t);
  }
  drawWords(t);
  return d ? t / d : 0;
}

/* ---------- 动画 ---------- */
const ring = new Ring($('ring'));
let form = 'desk', prev = 0;
function layout() {
  const w = innerWidth, h = innerHeight;
  const next = w <= 860 && h > w * 0.9 ? 'phone' : h < 560 || w < 960 ? 'low' : 'desk';
  if (next !== form || body.classList.contains('boot')) {
    form = root.dataset.form = next;
    body.classList.remove('boot');
    setOpen(form === 'desk', true);
    if (form !== 'phone' && body.dataset.view === 'lyrics') go('play');
  }
  root.style.setProperty('--h', h / 100 + 'px');
  const p = $('poster'), horizon = form === 'phone' && body.dataset.view === 'lyrics';
  if (horizon) {
    const r = w * 1.154, top = $('now').offsetTop + $('controls').offsetTop - 62;
    ring.resize({ horizon: true, cx: w / 2, cy: top + r, r, max: 44, half: Math.asin(0.37) });
  } else ring.resize({ top: form === 'phone' ? $('top').offsetTop + $('top').offsetHeight - 6 : 0, cx: p.offsetLeft, cy: p.offsetTop, r: p.offsetWidth / 2 + 3, max: p.offsetWidth * 0.29 });
  pageWords(); wakeFrame();
}
let framing = 0;
function wakeFrame() { if (!framing) framing = requestAnimationFrame(frame); }
function frame(now) {
  framing = 0;
  const dt = Math.min(0.1, (now - prev) / 1000 || 0); prev = now;
  if (open && now - touched > IDLE) setOpen(false);
  const p = tick();
  for (const k of ['a1', 'a2', 'a3', 'bg']) ringNow = { ...ringNow, [k]: ringNow[k].map((v, i) => v + (ringTo[k][i] - v) * (calm.matches ? 1 : Math.min(1, dt * 3))) };
  ring.colors = ringNow;
  let live = null;
  if (analyser && !audio.paused) { analyser.getByteFrequencyData(freq); live = freq; }
  if (body.dataset.view !== 'library' && !document.hidden) ring.draw(p, !audio.paused, live, dt, calm.matches);
  if (calm.matches) setTimeout(wakeFrame, 500); else wakeFrame();
}

/* ---------- 左侧列表：1 分钟没有操作就淡出收起 ---------- */
let open = true, touched = performance.now(), swapTimer;
function setOpen(v, now) {
  open = v; touched = performance.now();
  body.classList.toggle('open', v);
  body.classList.toggle('idle', !v && form === 'desk');
  $('panel').inert = !v; $('menu').setAttribute('aria-expanded', v);
  const wide = form === 'low' || (form === 'desk' && !v);
  if (body.classList.contains('wide') === wide) return;
  clearTimeout(swapTimer);
  if (now || calm.matches) { body.classList.toggle('wide', wide); body.classList.remove('swap'); return; }
  body.classList.add('swap');
  swapTimer = setTimeout(() => { body.classList.toggle('wide', wide); body.classList.remove('swap'); }, 350);
}
const openPanel = () => { go('play'); setOpen(true); };
let mx = -1, my = -1;
function wake(e) {
  if (e.type === 'pointermove') { if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) < 3) return; mx = e.clientX; my = e.clientY; }
  touched = performance.now();
  if (!open && form === 'desk') setOpen(true);
}
for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'input']) addEventListener(e, wake, { passive: true, capture: true });
$('lists').addEventListener('scroll', () => { touched = performance.now(); }, { passive: true });
$('menu').onclick = () => setOpen(true);
$('scrim').onclick = () => setOpen(false);

function row(s, on, pick, act, label, ic) {
  const dot = el('span', { class: 'dot', 'aria-hidden': 'true', 'data-k': toneKey(s) });
  tintDot(dot, toneKey(s)); dot.song = s; watcher.observe(dot);
  const b = el('button', { class: 'icon line', 'aria-label': `${label}《${s.name}》`, onclick: act }); b.append(icon(ic));
  return el('div', { class: 'row' + (on ? ' on' : '') },
    el('button', { class: 'pick', onclick: pick, 'aria-current': on ? 'true' : null }, dot,
      el('span', { class: 'who' }, el('b', {}, s.name), el('span', {}, s.artist || '未知歌手')), el('span', { class: 'dur' }, s.dur ? mmss(s.dur) : '')), b);
}
function drawPanel() {
  const box = $('lists'), top = box.scrollTop, q = S.term.toLowerCase(), out = [];
  const mine = S.queue.map((s, i) => [s, i]).filter(([s]) => !q || (s.name + ' ' + s.artist).toLowerCase().includes(q));
  if (!q || mine.length) out.push(el('p', { class: 'cap' }, q ? `播放列表里有 ${mine.length} 首` : `播放列表，${S.queue.length} 首`));
  for (const [s, i] of mine) out.push(row(s, i === S.at, () => { play(i); closeIfPhone(); }, () => removeAt(i), '移出列表', 'i-del'));
  if (!q && !S.queue.length) out.push(el('p', { class: 'tip' }, '列表是空的。在上面搜索，或到曲库添加本地音乐。'));
  if (q) {
    if (S.finding) out.push(el('p', { class: 'tip' }, `正在搜索${S.from === 'wy' ? '网易云' : ' QQ 音乐'}…`));
    else if (S.findError) out.push(el('p', { class: 'tip' }, S.findError));
    else if (S.found) {
      out.push(el('p', { class: 'cap' }, S.found.length ? `${S.found[0].id.startsWith('wy:') ? (S.from === 'wy' ? '网易云' : 'QQ 音乐没搜到，换成网易云') : 'QQ 音乐'}，${S.found.length} 首` : '没有找到，换个词试试'));
      for (const s of S.found) out.push(row(s, s.id === song()?.id, () => { playSong(s); closeIfPhone(); }, () => addSong(s), '加入列表', 'i-add'));
    }
  }
  box.replaceChildren(...out); box.scrollTop = top;
}
const closeIfPhone = () => { if (form !== 'desk') setOpen(false); };
function removeAt(i) {
  const now = i === S.at; S.queue.splice(i, 1);
  if (i < S.at) S.at--;
  if (S.at >= S.queue.length) S.at = 0;
  keep();
  if (now) {
    const was = !audio.paused; audio.pause(); audio.removeAttribute('src'); audio.load(); save('pos', 0);
    if (S.queue.length) play(S.at, { start: was }); else { showSong(); drawPanel(); }
  } else drawPanel();
}
function playSong(s) {
  let i = S.queue.findIndex((x) => x.id === s.id);
  if (i < 0) { i = S.queue.length ? S.at + 1 : 0; S.queue.splice(i, 0, { ...s }); }
  play(i);
}
function addSong(s) {
  if (S.queue.some((x) => x.id === s.id)) return toast('已经在列表里了');
  S.queue.push({ ...s }); keep(); drawPanel(); toast(`已加入《${s.name}》`);
}
let findTimer, findTurn = 0;
async function findNow() {
  const q = S.term, turn = ++findTurn; if (!q) return;
  S.finding = true; S.findError = ''; drawPanel();
  try { const r = await api(`search?from=${S.from}&q=${encodeURIComponent(q)}`); if (turn !== findTurn) return; S.found = r.songs; }
  catch (e) { if (turn !== findTurn) return; S.found = null; S.findError = e.message; }
  S.finding = false; drawPanel();
}
function drawFrom() { for (const b of document.querySelectorAll('#from button')) b.setAttribute('aria-pressed', b.dataset.from === S.from); }
for (const b of document.querySelectorAll('#from button')) b.onclick = () => {
  if (S.from === b.dataset.from) return;
  S.from = b.dataset.from; save('from', S.from); drawFrom();
  clearTimeout(findTimer); S.found = null; findNow();
};
drawFrom();
let composing = false;
function onFind() {
  S.term = $('find').value.trim(); S.found = null; S.findError = ''; S.finding = false; findTurn++;
  clearTimeout(findTimer); $('lists').scrollTop = 0; drawPanel();
  if (S.term) findTimer = setTimeout(findNow, 600);
}
$('find').addEventListener('compositionstart', () => { composing = true; });
$('find').addEventListener('compositionend', () => { composing = false; onFind(); });
$('find').addEventListener('input', () => { if (!composing) onFind(); });
$('find').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { clearTimeout(findTimer); findNow(); if (mobile) $('find').blur(); } });

/* ---------- 按钮 ---------- */
$('toggle').onclick = toggle; $('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
function drawMode() {
  const [name, ic] = MODES[S.mode];
  $('mode').textContent = name; $('mode-b').setAttribute('aria-label', '播放顺序：' + name); setIcon($('mode-b'), ic);
}
$('mode').onclick = () => { S.mode = (S.mode + 1) % 3; save('mode', S.mode); drawMode(); };
$('mode-b').onclick = () => { $('mode').onclick(); toast(MODES[S.mode][0]); };
function drawLike() {
  const on = !!song() && S.likes.some((x) => x.id === song().id);
  for (const id of ['like', 'like-b']) { $(id).classList.toggle('liked', on); $(id).setAttribute('aria-pressed', on); }
}
$('like').onclick = $('like-b').onclick = () => {
  const s = song(); if (!s) return;
  const had = S.likes.some((x) => x.id === s.id);
  S.likes = had ? S.likes.filter((x) => x.id !== s.id) : [s, ...S.likes];
  save('likes', S.likes); drawLike(); drawLibrary(); toast(had ? '已取消收藏' : '已收藏');
};
$('vol').value = S.vol; audio.volume = S.vol / 100;
$('vol').oninput = () => { S.vol = +$('vol').value; audio.volume = S.vol / 100; save('vol', S.vol); };
// iPhone 不允许网页调音量，用机身按键，这里就不显示了。
if (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) $('vol-box').hidden = true;
$('seek').oninput = () => seekTo($('seek').value / 1000);

const at = (e) => { const r = $('ring').getBoundingClientRect(), k = $('ring').offsetWidth / r.width; return ring.hit((e.clientX - r.left) * k, (e.clientY - r.top) * k); };
let drag = false;
$('ring').addEventListener('pointerdown', (e) => { const p = at(e); if (p != null) { drag = true; $('ring').setPointerCapture(e.pointerId); seekTo(p); } });
$('ring').addEventListener('pointermove', (e) => { const p = at(e); $('ring').style.cursor = p != null && audio.duration ? 'pointer' : ''; if (drag && p != null) seekTo(p); });
for (const e of ['pointerup', 'pointercancel']) $('ring').addEventListener(e, () => { drag = false; });

addEventListener('keydown', (e) => {
  if ($('app').hidden || $('qq-dialog').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { if (document.activeElement === $('find')) $('find').blur(); else closeIfPhone(); return; }
  if (e.target.closest?.('input, button, a')) return;
  if (e.key === ' ') { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowRight') audio.currentTime += 5;
  else if (e.key === 'ArrowLeft') audio.currentTime -= 5;
  else if (e.key === '/') { e.preventDefault(); openPanel(); $('find').focus(); }
});

/* ---------- 页面切换 ---------- */
function go(v) {
  if (!['play', 'lyrics', 'library'].includes(v) || (v === 'lyrics' && form !== 'phone')) v = 'play';
  body.dataset.view = v;
  for (const a of document.querySelectorAll('nav a')) a.dataset.go === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  $('library').inert = v !== 'library'; $('now').inert = v === 'library';
  if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
  if (v === 'library') drawLibrary();
  if (form !== 'desk') setOpen(false);
  if (!$('app').hidden && !body.classList.contains('boot')) layout();
}
addEventListener('hashchange', () => go(location.hash.slice(1)));
addEventListener('resize', () => { if (!$('app').hidden && !(mobile && document.activeElement === $('find'))) layout(); });

/* ---------- 曲库 ---------- */
const lists = () => [
  { id: 'likes', name: '我的收藏', songs: S.likes }, { id: 'recent', name: '最近播放', songs: S.recent }, { id: 'local', name: '本地音乐', songs: S.local },
  ...S.lists.map((l) => ({ ...l, remote: true, songs: S.listSongs[l.id] })),
];
const PHASE = [300, 73, 45, -52, -79, 100, -30, 58, -100];
let moonPaths;
function moon(i) {
  if (!moonPaths) {
    let halo = '', grain = '';
    for (let k = 0; k < 180; k++) {
      const a = (k / 180) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), n = Math.abs(Math.sin((k + 1) * 12.9898) * 43758.5453) % 1;
      const p = (r) => (130 + c * r).toFixed(1) + ' ' + (130 + s * r).toFixed(1);
      halo += 'M' + p(104) + 'L' + p(107 + 18 * n * (0.6 + 0.4 * Math.sin(a * 3))); grain += 'M' + p(30 + 60 * n) + 'L' + p(100);
    }
    moonPaths = { halo, grain };
  }
  const t = document.createElement('template'), dx = PHASE[i % PHASE.length];
  t.innerHTML = `<svg viewBox="0 0 260 260" aria-hidden="true"><defs><clipPath id="mc${i}"><circle cx="130" cy="130" r="100"/></clipPath><linearGradient id="mg${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0c8"/><stop offset=".4" stop-color="#dcb466"/><stop offset="1" stop-color="#7d5820"/></linearGradient></defs><path class="halo" d="${moonPaths.halo}" stroke="#d9b266" fill="none"/><g clip-path="url(#mc${i})"><path d="M30 30h200v200H30z" fill="url(#mg${i})"/><path d="${moonPaths.grain}" stroke="#7d5a22" stroke-width=".7" opacity=".5" fill="none"/>${dx === 300 ? '' : `<circle cx="${130 + dx}" cy="130" r="102" fill="#080604"/>`}</g><circle cx="130" cy="130" r="100" fill="none" stroke="#dcb970"/></svg>`;
  return t.content.firstChild;
}
function drawLibrary() {
  if (body.dataset.view !== 'library') return;
  const all = lists(), hour = new Date().getHours();
  $('hello').textContent = hour >= 18 || hour < 5 ? '今晚想听什么' : '今天想听什么';
  $('qq').textContent = S.qq ? '退出 QQ 音乐' : '登录 QQ 音乐';
  if (!all.some((l) => l.id === S.pickList)) S.pickList = 'likes';
  $('moons').replaceChildren(...all.map((l, i) => el('button', { class: 'moon', 'aria-pressed': String(l.id === S.pickList), onclick: () => pickList(l.id) }, moon(i), el('b', {}, l.name), el('span', {}, (l.songs?.length ?? l.count) + ' 首'))));
  const cur = all.find((l) => l.id === S.pickList), songs = cur.songs || [];
  $('list-name').textContent = cur.name; $('play-all').hidden = !songs.length;
  $('play-all').onclick = () => playList(songs, S.mode === 2 ? Math.floor(Math.random() * songs.length) : 0);
  const empty = { likes: '还没有收藏。播放时点一下心形，就会出现在这里。', recent: '还没有播放记录。', local: '还没有本地音乐。点「添加本地音乐」选择文件，同名的 .lrc 歌词可以一起选。' };
  $('songs').replaceChildren(...(songs.length ? songs.map((s, i) => {
    const del = cur.id === 'local', b = el('button', { class: 'icon line', 'aria-label': `${del ? '删除' : '加入列表'}《${s.name}》`, onclick: () => (del ? removeLocal(s) : addSong(s)) });
    b.append(icon(del ? 'i-del' : 'i-add'));
    const d = el('div', { class: 'song' }, el('button', { class: 'go', onclick: () => playList(songs, i) }, el('b', {}, s.name), el('span', {}, s.artist || '未知歌手'), el('span', {}, s.album || ''), el('i', {}, s.dur ? mmss(s.dur) : '')), b);
    d.dataset.id = s.id; return d;
  }) : [el('p', { class: 'tip' }, cur.error || (cur.remote && !cur.songs ? '正在读取歌单…' : empty[cur.id] || '这个歌单是空的。'))]));
  markSongs();
}
function markSongs() { for (const d of document.querySelectorAll('#songs .song')) d.classList.toggle('on', d.dataset.id === song()?.id); }
function playList(songs, i) { S.queue = songs.map((s) => ({ ...s })); play(i); go('play'); }
async function pickList(id) {
  S.pickList = id; drawLibrary();
  const l = S.lists.find((x) => x.id === id);
  if (!l || S.listSongs[id]) return;
  l.error = '';
  try { S.listSongs[id] = (await api('playlist/' + id)).songs; } catch (e) { l.error = e.message; }
  drawLibrary();
}
async function loadLists() {
  try { S.lists = (await api('playlists')).lists; } catch (e) { toast(e.message); }
  drawLibrary();
}

/* ---------- 本地音乐 ---------- */
$('add-local').onclick = () => $('files').click();
$('files').onchange = async () => { const f = [...$('files').files]; $('files').value = ''; await addFiles(f); };
async function readText(f) {
  const b = await f.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('gbk').decode(b); }
}
async function addFiles(files) {
  const stem = (n) => n.replace(/\.[^.]+$/, ''), lrcs = new Map(), added = []; let bad = 0;
  for (const f of files) if (/\.lrc$/i.test(f.name)) lrcs.set(stem(f.name), await readText(f));
  const music = files.filter((f) => /^audio\//.test(f.type) || /\.(mp3|flac|m4a|aac|wav|ogg|opus)$/i.test(f.name));
  if (music.length) toast(`正在添加 ${music.length} 首…`);
  for (const f of music) {
    const id = `local:${f.name}:${f.size}`;
    if (S.local.some((s) => s.id === id)) continue;
    const t = await readTags(f);
    try { await putFile(id, { file: f, cover: t.cover, lrc: lrcs.get(stem(f.name)) || t.lrc }); } catch { bad++; continue; }
    added.push({ id, name: t.name, artist: t.artist, album: t.album, cover: !!t.cover, dur: 0 });
  }
  // 单独补选歌词：文件名相同就配上。
  for (const [name, lrc] of lrcs) for (const s of S.local) if (stem(s.id.slice(6, s.id.lastIndexOf(':'))) === name) { const f = await getFile(s.id); if (f) await putFile(s.id, { ...f, lrc }); if (s.id === song()?.id) loadLyric(s); }
  S.local = [...added, ...S.local]; save('local', S.local); navigator.storage?.persist?.();
  S.pickList = 'local'; drawLibrary();
  if (bad) toast(`${bad} 首没存下，可能是空间不够`); else if (added.length) toast(`已添加 ${added.length} 首`); else if (music.length) toast('这些歌已经添加过了');
  for (const s of added) await enrich(s);
}
// 本地歌没有时长、歌手图或歌词时，补上。
async function enrich(s) {
  const f = await getFile(s.id).catch(() => null); if (!f) return;
  const more = { dur: await new Promise((ok) => {
    const a = new Audio(), u = URL.createObjectURL(f.file), end = (v) => { clearTimeout(t); URL.revokeObjectURL(u); a.removeAttribute('src'); ok(v); };
    const t = setTimeout(() => end(0), 8000);
    a.preload = 'metadata'; a.onloadedmetadata = () => end(Number.isFinite(a.duration) ? Math.round(a.duration) : 0); a.onerror = () => end(0); a.src = u;
  }) };
  if (s.artist && (!s.cover || !f.lrc)) {
    const m = await api(`match?name=${encodeURIComponent(s.name)}&artist=${encodeURIComponent(s.artist.split(' / ')[0])}`).catch(() => null);
    if (m) { if (!s.cover) { more.singerMid = m.singerMid; more.albumMid = m.albumMid; } more.lyricMid = m.mid; }
  }
  for (const list of [S.local, S.queue, S.likes, S.recent]) for (const x of list) if (x.id === s.id) Object.assign(x, more);
  for (const k of ['local', 'queue', 'likes', 'recent']) save(k, S[k]);
  drawLibrary(); drawPanel();
  if (song()?.id === s.id) { if (more.singerMid || more.albumMid) showPoster(song()); if (!words.lines.length) loadLyric(song()); }
}
async function removeLocal(s) {
  await dropFile(s.id).catch(() => {});
  for (const k of ['local', 'likes', 'recent']) { S[k] = S[k].filter((x) => x.id !== s.id); save(k, S[k]); }
  const i = S.queue.findIndex((x) => x.id === s.id); if (i >= 0) removeAt(i);
  drawLike(); drawLibrary(); toast(`已从这台设备删除《${s.name}》，原文件不受影响`);
}
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); if (!$('app').hidden && e.dataTransfer.files.length) { go('library'); addFiles([...e.dataTransfer.files]); } });

/* ---------- QQ 音乐扫码登录 ---------- */
let qrTurn = 0;
async function startQr() {
  const turn = ++qrTurn;
  $('qr').replaceChildren(); $('qr-msg').textContent = '正在取二维码…';
  try {
    const { id, img } = await api('qq/start', {});
    if (turn !== qrTurn) return;
    $('qr').replaceChildren(el('img', { src: img, alt: '登录二维码' }));
    $('qr-msg').textContent = '用手机 QQ 扫一扫，并在手机上确认。';
    while (turn === qrTurn) {
      await new Promise((r) => setTimeout(r, 2500));
      if (turn !== qrTurn) return;
      const { state } = await api('qq/check', { id });
      if (turn !== qrTurn) return;
      if (state === 'ok') { S.qq = true; $('qq-dialog').close(); toast('QQ 音乐已登录'); drawLibrary(); loadLists(); return; }
      if (state === 'expired') { $('qr-msg').textContent = '二维码过期了，请刷新。'; return; }
    }
  } catch (e) { if (turn === qrTurn) $('qr-msg').textContent = e.message; }
}
$('qq').onclick = async () => {
  if (!S.qq) { $('qq-dialog').showModal(); startQr(); return; }
  try { await api('qq/logout', {}); S.qq = false; S.lists = []; S.listSongs = {}; toast('已退出 QQ 音乐'); drawLibrary(); } catch (e) { toast(e.message); }
};
$('qr-again').onclick = startQr; $('qr-close').onclick = () => $('qq-dialog').close();
$('qq-dialog').addEventListener('close', () => { qrTurn++; });

/* ---------- 启动 ---------- */
applyPalette(ringNow); drawMode();
resumeAt = load('pos', 0);
enter().catch((e) => { if ($('gate').hidden) { showGate(); $('gate-msg').textContent = e.message; } });
document.fonts?.ready.then(() => { if (!$('app').hidden) layout(); });
