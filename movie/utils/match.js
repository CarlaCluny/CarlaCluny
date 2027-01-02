/**
 * 片名模糊匹配
 * ------------------------------------------------------------
 * 从准到不准分两档：
 *   第一档  片名里有这几个字（不管空格、标点、繁简、大小写，「第二季」和「2」算一样）、
 *           拼音或首字母（qingyunian、qyn）、同音字（庆余念）
 *   第二档  多打少打错打了字（庆年、年庆余）、打的比片名还多（庆余年全集）
 * 第一档一部都没有才用第二档，免得搜得到的时候后面跟一串不相干的。
 */
const { setImmediate: breathe } = require('timers/promises');
const { simple, pinyin, other } = require('./hanzi');

const MAX_WORD = 40;
const NEAR_LIMIT = 60;
const BATCH = 2000; // 每比完这么多部让一让，不耽误正在转发的视频

// ---------- 把文字变成好比较的样子 ----------

/** 去掉空格标点，全角变半角，繁体变简体，大写变小写 */
function plainOf(text) {
  const half = String(text || '').replace(/[Ⅰ-Ⅻ]/g, (c) => String(c.charCodeAt(0) - 0x215f)).normalize('NFKC').toLowerCase();
  return Array.from(half, (c) => simple.get(c) || c).join('').replace(/[^\p{L}\p{N}]+/gu, '');
}

const DIGITS = '零一二三四五六七八九';
function toNumber(text) {
  if (/^\d+$/.test(text)) return String(Number(text));
  const m = /^([一二三四五六七八九])?(十)?([一二三四五六七八九])?$/.exec(text);
  if (!m || (!m[2] && m[1] && m[3])) return text;
  const digit = (c) => (c ? DIGITS.indexOf(c) : 0);
  return String(m[2] ? (m[1] ? digit(m[1]) : 1) * 10 + digit(m[3]) : digit(m[1] || m[3]));
}

/** 第二季、第2部、Season 2、S02 都写成 2 */
const numberOf = (plain) =>
  plain.replace(/第([零一二三四五六七八九十\d]+)[季部期辑]/g, (_, n) => toNumber(n)).replace(/season0*(\d+)|(?<![a-z])s0*(\d+)(?![a-z\d])/g, '$1$2');

const sounds = new Map();
for (const s of new Set([...pinyin.values(), ...other.values()])) sounds.set(s, String.fromCharCode(0xe000 + sounds.size));
/** 每个汉字换成它的读音，同音字就变成一样的了 */
const soundOf = (text) => Array.from(text, (c) => sounds.get(pinyin.get(c)) || c).join('');

function toEntry(id, name, time = '') {
  const plain = plainOf(name);
  const number = numberOf(plain);
  return { id, time, plain, number: number === plain ? plain : number, sound: soundOf(number) };
}

// ---------- 比较 ----------

/** a 在 b 里的位置：完全一样最高，开头次之，中间再次；片名多出来的字越少越靠前 */
function place(a, b) {
  const at = b.indexOf(a);
  if (at < 0) return 0;
  if (a.length === b.length) return 1000;
  return (at ? 800 : 900) - Math.min(90, b.length - a.length);
}

/** 声母韵母容易混的按一样算：zh/z、ch/c、sh/s、ng/n */
const loose = (s) => s.replace(/([zcs])h/g, '$1').replace(/ng/g, 'n');
const READINGS = [new Map(), new Map()]; // 每个字能怎么打：严格的、放宽的
function readingsOf(c, relaxed) {
  const cache = READINGS[relaxed ? 1 : 0];
  let list = cache.get(c);
  if (!list) {
    const full = [pinyin.get(c), other.get(c)].filter(Boolean).map((s) => (relaxed ? loose(s) : s));
    list = [...new Set([...full, ...full.map((s) => s[0])])];
    cache.set(c, list);
  }
  return list;
}

/** 从第 start 个字开始，能不能用全拼、首字母、汉字混着打出 word；返回用了几个字，打不出来是 0 */
function typed(word, text, start, relaxed) {
  let ends = [0];
  for (let i = start; i < text.length; i++) {
    const next = new Set();
    for (const at of ends) {
      if (text[i] === word[at]) next.add(at + 1);
      for (const s of readingsOf(text[i], relaxed)) {
        if (word.startsWith(s, at)) next.add(at + s.length);
        else if (at + s.length > word.length && s.startsWith(word.slice(at))) next.add(word.length); // 最后一个字只打了一半
      }
    }
    if (next.has(word.length)) return i - start + 1;
    if (!next.size) return 0;
    ends = next;
  }
  return 0;
}

function spell(word, text, relaxed = false) {
  let best = 0;
  for (let i = 0; i < text.length; i++) {
    const used = typed(word, text, i, relaxed);
    if (used) best = Math.max(best, (i ? 600 : 680) + Math.round((90 * used) / text.length));
  }
  return best;
}

function toQuery(keyword) {
  const raw = String(keyword || '').trim().slice(0, MAX_WORD);
  const plain = plainOf(raw);
  const number = numberOf(plain);
  const words = raw.split(/\s+/).map(plainOf).filter(Boolean).map((w) => [w, numberOf(w)]);
  return {
    plain, number, words,
    sound: soundOf(number),
    // 只剩一两个字时（第二季 → 2）不能拿去比，2012 也会算进来
    useNumber: number === plain || number.length >= 3,
    latin: /[a-z]/.test(plain) && plain.length >= 2,
    chinese: soundOf(number) !== number
  };
}

/** 第一档 */
function exact(q, t) {
  const score = Math.max(place(q.plain, t.plain), q.useNumber ? place(q.number, t.number) : 0);
  if (score) return score;
  if (q.words.length > 1 && q.words.every(([w, n]) => t.plain.includes(w) || (n.length > 1 && t.number.includes(n)))) return 700 - Math.min(90, t.plain.length);
  if (q.latin) return spell(q.number, t.number);
  if (q.chinese && q.number.length >= 3) return place(q.sound, t.sound) * 0.6;
  return 0;
}

/** word 要改几个字才能在 text 里找到，超过 most 就不算了 */
function edits(word, text, most) {
  let row = new Array(text.length + 1).fill(0);
  for (let i = 1; i <= word.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= text.length; j++) {
      next[j] = Math.min(row[j - 1] + (word[i - 1] === text[j - 1] ? 0 : 1), row[j] + 1, next[j - 1] + 1);
      if (next[j] < least) least = next[j];
    }
    if (least > most) return Infinity;
    row = next;
  }
  return Math.min(...row);
}

/** word 的字按顺序都在 text 里，中间隔开的不超过它自己那么长 */
function inOrder(word, text) {
  for (let start = text.indexOf(word[0]); start >= 0; start = text.indexOf(word[0], start + 1)) {
    let at = start;
    for (let i = 1; i < word.length && at >= 0; i++) at = text.indexOf(word[i], at + 1);
    if (at >= 0 && at - start < word.length * 2) return true;
  }
  return false;
}

/** 第二档 */
function near(q, t) {
  const size = q.sound.length;
  const extra = Math.min(60, Math.abs(t.number.length - q.number.length) * 3);
  let score = 0;
  // 打的比片名还多
  const part = t.plain.length >= 2 && q.plain.includes(t.plain) ? t.plain.length : t.number.length >= 2 && q.number.includes(t.number) ? t.number.length : 0;
  if (part && part / q.plain.length >= 0.4) score = 420 + Math.round((90 * part) / q.plain.length);
  // 打错、多打、少打
  let shared = 0;
  for (const c of q.sound) if (t.sound.includes(c)) shared++;
  const most = q.chinese ? (size < 3 ? 0 : size < 5 ? 1 : size < 8 ? 2 : 3) : size < 5 ? 0 : size < 9 ? 1 : 2;
  if (shared >= size - most) {
    const wrong = edits(q.sound, t.sound, most);
    if (wrong <= most) score = Math.max(score, (size < 3 ? 370 : 460) - wrong * 60 - extra); // 两个字的同音词太多，往后排
  }
  if (q.chinese && shared === size && size >= 2) {
    if (inOrder(q.sound, t.sound)) score = Math.max(score, 400 - extra);
    else if (size >= 3 && t.sound.length <= size * 2 + 2) score = Math.max(score, 300 - extra);
  }
  if (q.latin) score = Math.max(score, spell(loose(q.number), t.number, true) * 0.6);
  if (q.words.length > 1) {
    const hit = q.words.filter(([w]) => w.length >= 2 && t.plain.includes(w)).reduce((n, [w]) => n + w.length, 0);
    if (hit) score = Math.max(score, 200 + Math.round((90 * hit) / q.plain.length));
  }
  // 同样的错法，字对得上的排前面
  const right = Array.from(q.number).filter((c) => t.number.includes(c)).length;
  return score && score + Math.round((120 * right) / q.number.length);
}

const order = (a, b) => b.score - a.score || (a.entry.time < b.entry.time ? 1 : a.entry.time > b.entry.time ? -1 : 0);

async function pass(q, entries, compare) {
  const hits = [];
  let n = 0;
  for (const entry of entries) {
    const score = compare(q, entry);
    if (score) hits.push({ entry, score });
    if (++n % BATCH === 0) await breathe();
  }
  return hits.sort(order);
}

/** 在 entries 里找 keyword → { ids, near }；near 表示没有对得上的，给的是相近的 */
async function rank(keyword, entries) {
  const q = toQuery(keyword);
  if (!q.plain) return { ids: [], near: false };
  const sure = await pass(q, entries, exact);
  if (sure.length) return { ids: sure.map((h) => h.entry.id), near: false };
  const maybe = await pass(q, entries, near);
  return { ids: maybe.filter((h) => h.score >= maybe[0].score - 160).slice(0, NEAR_LIMIT).map((h) => h.entry.id), near: true };
}

module.exports = { toEntry, rank };
