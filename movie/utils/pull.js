/**
 * 从夸克取视频文件给用户看
 * ------------------------------------------------------------
 * 线上量到每条连接只有几十到两百多 KB/s，和视频本身需要的差不多，还时不时没有回应。
 * 所以把文件切成小块，几条连接同时取，哪块断了就从断的地方接着取；
 * 取过的块在内存里留一会儿，拖回去、别人看同一集时不用再取。不存硬盘。
 */
const { once } = require('events');
const { setTimeout: sleep } = require('timers/promises');

const PIECE = 256 * 1024;
const LANES = 6; // 每个人最多同时开几条连接，和浏览器对一个网站的上限一样
const KEEP = 48 * 1024 * 1024; // 所有人加起来最多在内存里留多少
const TRIES = 6; // 一块连续失败几次才放弃
const REFUSALS = 3; // 被明确拒绝几次就放弃
const STALL = 4000; // 这么久没有数据就换条连接
const LINGER = 2000; // 没人要的块过这么久还没人要就不取了
const MAX_INDEX = 12 * 1024 * 1024;

const files = new Map(); // 文件编号 -> { id, size, type, pieces: Map(第几块 -> 块) }
const recent = new Set(); // 所有的块，最久没用的在最前面

function fileOf(id) {
  if (!files.has(id)) files.set(id, { id, size: 0, type: '', pieces: new Map() });
  return files.get(id);
}

function drop(piece) {
  recent.delete(piece);
  const { file, n } = piece;
  if (file.pieces.get(n) === piece) file.pieces.delete(n);
  if (!file.pieces.size && files.get(file.id) === file) files.delete(file.id);
}

function makeRoom() {
  let left = recent.size * PIECE - KEEP;
  for (const piece of recent) {
    if (left <= 0) return;
    if (!piece.done || piece.wanted) continue;
    drop(piece);
    left -= PIECE;
  }
}

/** 告诉在等这一块的人：有新数据了，或者取不到了 */
function tell(piece) {
  const { waiting } = piece;
  piece.waiting = [];
  for (const go of waiting) go();
}

function giveUp(piece, error) {
  piece.error = error;
  drop(piece); // 下次有人要时重新取
  tell(piece);
  if (piece.stream) piece.stream.destroy();
}

/** source(range, 失败过几次) 返回一个带数据流的响应 */
async function fetchPiece(piece, source) {
  const { file, start, end } = piece;
  let refusals = 0;
  for (let fails = 0; !piece.error; ) {
    let timer;
    try {
      const response = await source(`bytes=${start + piece.have}-${(file.size ? Math.min(end, file.size) : end) - 1}`, fails);
      const stream = (piece.stream = response.data);
      if (piece.error) return stream.destroy();
      const [, from, total] = /^bytes (\d+)-\d+\/(\d+)$/.exec(response.headers['content-range'] || '') || [];
      if (response.status !== 206 || Number(from) !== start + piece.have || (file.size && Number(total) !== file.size)) {
        stream.destroy();
        files.delete(file.id); // 以前取的那些不能再和新的混着用
        throw Object.assign(new Error(response.status === 206 ? '视频文件变了' : '夸克不支持只取一段'), { final: true });
      }
      file.size = Number(total);
      file.type = response.headers['content-type'] || '';
      piece.data = piece.data || Buffer.allocUnsafe(Math.min(end, file.size) - start);
      tell(piece);
      const watch = () => {
        clearTimeout(timer);
        timer = setTimeout(() => stream.destroy(new Error('夸克没有继续发数据')), STALL);
      };
      watch();
      for await (const chunk of stream) {
        watch();
        piece.have += chunk.copy(piece.data, piece.have);
        fails = 0;
        tell(piece);
      }
      if (piece.have >= piece.data.length) break;
      throw new Error('夸克提前断开了');
    } catch (e) {
      if (piece.error) return;
      const status = e.response && e.response.status;
      if (e.response && e.response.data && e.response.data.destroy) e.response.data.destroy();
      piece.retries++;
      if (status) refusals++;
      if (e.final || e.name === 'QuarkError' || status === 416 || refusals >= REFUSALS || ++fails >= TRIES) return giveUp(piece, e);
      await sleep(Math.min(150 * fails, 800));
    } finally {
      clearTimeout(timer);
    }
  }
  if (piece.error) return;
  piece.done = true;
  piece.stream = null;
  tell(piece);
  makeRoom();
}

/** 第 n 块。拖到一块中间时 at 是拖到的位置，前面的部分用不上，就不取了 */
function pieceOf(file, n, source, at = 0) {
  const start = Math.max(n * PIECE, at - (at % 4096));
  let piece = file.pieces.get(n);
  if (!piece || start < piece.start) {
    if (piece) recent.delete(piece);
    piece = { file, n, start, end: (n + 1) * PIECE, data: null, stream: null, have: 0, done: false, error: null, wanted: 0, retries: 0, waiting: [] };
    file.pieces.set(n, piece);
    fetchPiece(piece, source);
  }
  recent.delete(piece);
  recent.add(piece);
  return piece;
}

/** 记着自己要哪些块；没人要又还没取完的，过一会儿就不取了，让出带宽 */
function holder() {
  let held = new Set();
  const release = (piece) => {
    if (--piece.wanted || piece.done || piece.error) return;
    setTimeout(() => piece.wanted || piece.done || piece.error || giveUp(piece, new Error('没人要了')), LINGER).unref();
  };
  return (pieces) => {
    const now = new Set(pieces);
    for (const piece of now) if (!held.has(piece)) piece.wanted++;
    for (const piece of held) if (!now.has(piece)) release(piece);
    held = now;
  };
}

/** 等这一块取到 ready 说够了为止 */
async function until(piece, ready) {
  while (!ready() && !piece.error) await new Promise((go) => piece.waiting.push(go));
  if (!ready()) throw piece.error;
}

/** 浏览器要的范围 → [起, 止]，不合理时为 null */
function rangeOf(header, size) {
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(header || 'bytes=0-') || [];
  if (a === undefined || (!a && !b)) return [0, size - 1];
  const from = a ? Number(a) : Math.max(0, size - Number(b));
  const to = a && b ? Math.min(Number(b), size - 1) : size - 1;
  return from <= to ? [from, to] : null;
}

/** 把浏览器要的那一段发给它；onData 每发一次调一次 */
async function send(req, res, { id, source, onData }) {
  const file = fileOf(id);
  const asked = req.headers.range;
  const gone = new AbortController();
  res.once('close', () => gone.abort());
  const hold = holder();
  try {
    if (!file.size) {
      const at = Number((/^bytes=(\d+)-/.exec(asked || '') || [])[1]) || 0;
      const first = pieceOf(file, Math.floor(at / PIECE), source, at);
      hold([first]);
      await until(first, () => file.size);
    }
    const range = rangeOf(asked, file.size);
    if (!range) return res.status(416).set('Content-Range', `bytes */${file.size}`).end();

    const [from, to] = range;
    res.set({ 'Content-Type': /^video\//.test(file.type) ? file.type : 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(to - from + 1) });
    if (asked) res.status(206).set('Content-Range', `bytes ${from}-${to}/${file.size}`);
    if (req.method === 'HEAD') return res.end();
    res.flushHeaders();

    for (let at = from; at <= to && !gone.signal.aborted; ) {
      const n = Math.floor(at / PIECE);
      const piece = pieceOf(file, n, source, at);
      const ahead = between(at, Math.min(to, at + LANES * PIECE)).slice(1, LANES);
      hold([piece, ...ahead.map((i) => pieceOf(file, i, source))]);
      const offset = at - piece.start;
      await until(piece, () => piece.have > offset || gone.signal.aborted);
      if (gone.signal.aborted) return;
      const part = piece.data.subarray(offset, Math.min(piece.have, to + 1 - piece.start));
      at += part.length;
      onData();
      // 用户那边收得慢就等一等，不提前把整部都取来
      if (!res.write(part)) await once(res, 'drain', { signal: gone.signal }).catch(() => {});
    }
    res.end();
  } finally {
    hold([]);
  }
}

/** 从 from 到 to 是哪几块 */
function between(from, to) {
  const first = Math.floor(from / PIECE);
  return Array.from({ length: Math.floor(to / PIECE) - first + 1 }, (_, i) => first + i);
}

/** 几条连接一起取好这几块；left 清空就不再取新的 */
async function load(file, left, source, hold, lanes) {
  const mine = new Set();
  const lane = async () => {
    for (let n; (n = left.shift()) !== undefined; ) {
      const piece = pieceOf(file, n, source);
      hold(mine.add(piece));
      await until(piece, () => piece.done);
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
}

/** 播放前先取好 mp4 的目录（常有几 MB，不全部拿到浏览器出不了画面） */
async function prepare(id, source) {
  const file = fileOf(id);
  const hold = holder();
  try {
    const first = pieceOf(file, 0, source);
    hold([first]);
    for (let at = 0; at + 16 <= PIECE; ) {
      await until(first, () => first.have >= at + 16 || first.done);
      if (first.have < at + 16) return;
      const name = first.data.toString('latin1', at + 4, at + 8);
      let size = first.data.readUInt32BE(at);
      if (size === 1) size = Number(first.data.readBigUInt64BE(at + 8));
      if (size < 8) return;
      if (name === 'moov' || name === 'mdat') {
        // 目录在最后面的，把视频数据后面的部分取来
        const [from, to] = name === 'mdat' ? [at + size, file.size - 1] : [at, Math.min(at + size, file.size) - 1];
        if (from > to || to - from > MAX_INDEX) return;
        return await load(file, between(from, to), source, hold, 2); // 可能是替下一集取的，慢一点，不抢正在看的
      }
      at += size;
    }
  } finally {
    hold([]);
  }
}

/** 试一下几条连接一起取有多快 → { size, bytes, seconds, retries }，只取以前没取过的地方，最多试 6 秒 */
async function speed(id, source) {
  const file = fileOf(id);
  const hold = holder();
  const quit = new AbortController();
  try {
    const first = pieceOf(file, 0, source);
    hold([first]);
    await until(first, () => file.size);
    const all = Math.ceil(file.size / PIECE);
    const fresh = [...Array(all).keys()].map((i) => (i + (all >> 1)) % all).filter((n) => !file.pieces.has(n)).slice(0, 32);
    const start = Date.now();
    let seen = [];
    const job = load(file, fresh, source, (pieces) => hold((seen = [...pieces])), LANES);
    const failed = await Promise.race([job.then(() => null, (e) => e), sleep(6000, null, { signal: quit.signal }).catch(() => null)]);
    const seconds = (Date.now() - start) / 1000;
    const sum = (key) => seen.reduce((total, p) => total + p[key], 0);
    const result = { size: file.size, bytes: sum('have'), seconds, retries: sum('retries') };
    fresh.length = 0;
    job.catch(() => {});
    if (failed && !result.bytes) throw failed;
    return result;
  } finally {
    quit.abort();
    hold([]);
  }
}

module.exports = { send, prepare, speed };
