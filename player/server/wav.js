// 高规格 WAV（24/32 位、88.2kHz 以上）边读边转成 16 位 44.1/48kHz，手机浏览器才放得出来。
// 输出大小事先就能算准，所以任意位置都能直接开始，拖动进度不受影响。
export const HEAD = 44;

// 找到格式和声音数据的位置。read(from, length) 返回文件里的一小块。
export async function wavInfo(read, total) {
  let base = 0, b = await read(0, 4096), pos = 12, fmt = null;
  for (let n = 0; n < 40 && pos + 8 <= total; n++) {
    if (pos + 48 > base + b.length && base + b.length < total) { base = pos; b = await read(pos, 4096); }
    const i = pos - base;
    if (i + 8 > b.length) return null;
    const v = new DataView(b.buffer, b.byteOffset, b.length), id = String.fromCharCode(...b.subarray(i, i + 4)), size = v.getUint32(i + 4, true);
    if (id === 'fmt ' && i + 24 <= b.length) {
      let tag = v.getUint16(i + 8, true);
      const ch = v.getUint16(i + 10, true), rate = v.getUint32(i + 12, true), align = v.getUint16(i + 20, true), bits = v.getUint16(i + 22, true);
      if (tag === 0xfffe && size >= 40 && i + 34 <= b.length) tag = v.getUint16(i + 32, true);
      fmt = { tag, ch, rate, align, bits };
    } else if (id === 'data') {
      if (!fmt) return null;
      const start = pos + 8, len = Math.min(size || Infinity, total - start);
      return { ...fmt, start, frames: Math.floor(len / fmt.align) };
    }
    pos += 8 + size + (size & 1);
  }
  return null;
}

// 需要转换时返回转换方案；普通 CD 规格或不认识的格式返回 null，原样播放。
export function plan(w) {
  if (!w || w.ch < 1 || w.ch > 2 || !w.frames) return null;
  const bytes = w.bits / 8;
  if (!((w.tag === 1 && [16, 24, 32].includes(w.bits)) || (w.tag === 3 && w.bits === 32)) || w.align !== bytes * w.ch) return null;
  let down = 1;
  while (w.rate / down > 48000) down *= 2;
  if (!Number.isInteger(w.rate / down)) return null;
  if (down === 1 && w.bits === 16) return null;
  const frames = Math.floor(w.frames / down), size = frames * w.ch * 2;
  if (!frames) return null;
  return { ...w, bytes, down, outRate: w.rate / down, outFrames: frames, total: HEAD + size };
}

export function header(p) {
  const b = Buffer.alloc(HEAD), size = p.total - HEAD;
  b.write('RIFF', 0); b.writeUInt32LE(size + 36, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(p.ch, 22); b.writeUInt32LE(p.outRate, 24); b.writeUInt32LE(p.outRate * p.ch * 2, 28);
  b.writeUInt16LE(p.ch * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(size, 40);
  return b;
}

// 低通滤波：降采样前去掉人耳听不到的超高频，否则会变成杂音。
const filters = new Map();
function filter(down) {
  if (down === 1) return Float64Array.of(1);
  if (filters.has(down)) return filters.get(down);
  const half = 24 * down, h = new Float64Array(half * 2 + 1), fc = 0.47 / down;
  let sum = 0;
  for (let i = -half; i <= half; i++) {
    const x = i / (half + 1), w = 0.42 + 0.5 * Math.cos(Math.PI * x) + 0.08 * Math.cos(2 * Math.PI * x);
    sum += h[i + half] = (i ? Math.sin(2 * Math.PI * fc * i) / (Math.PI * i) : 2 * fc) * w;
  }
  for (let i = 0; i < h.length; i++) h[i] /= sum;
  filters.set(down, h);
  return h;
}

function decode(p, b, out, at) {
  const n = b.length / p.bytes;
  if (p.tag === 3) for (let i = 0; i < n; i++) out[at + i] = b.readFloatLE(i * 4);
  else if (p.bits === 24) for (let i = 0, j = 0; i < n; i++, j += 3) out[at + i] = ((b[j] << 8 | b[j + 1] << 16 | b[j + 2] << 24) >> 8) / 8388608;
  else if (p.bits === 32) for (let i = 0; i < n; i++) out[at + i] = b.readInt32LE(i * 4) / 2147483648;
  else for (let i = 0; i < n; i++) out[at + i] = b.readInt16LE(i * 2) / 32768;
}

// 产出转换后文件的第 from 到 to 字节。read(from, to) 按字节范围读取原文件。
export async function* convert(p, from, to, read) {
  if (from < HEAD) yield header(p).subarray(from, Math.min(HEAD, to + 1));
  if (to < HEAD) return;
  const { ch, down, align } = p, h = filter(down), half = (h.length - 1) / 2, unit = ch * 2;
  let f = Math.floor((Math.max(from, HEAD) - HEAD) / unit), skip = Math.max(from, HEAD) - HEAD - f * unit, left = to - Math.max(from, HEAD) + 1;
  const last = Math.floor((to - HEAD) / unit);
  let first = Math.max(0, f * down - half);                       // hist 里第一帧在原文件中的序号
  const stop = Math.min(p.frames, last * down + half + 1);
  let hist = new Float32Array(0), rest = Buffer.alloc(0);

  const make = (ready) => {   // 输入已经读到第 ready 帧（不含），能算多少算多少
    const end = Math.min(last + 1, ready >= stop ? last + 1 : Math.floor((ready - half - 1) / down) + 1);
    if (end <= f) return null;
    const out = Buffer.allocUnsafe((end - f) * unit), have = hist.length / ch;
    for (let n = f, o = 0; n < end; n++) {
      const c = n * down - half - first, lo = Math.max(0, -c), hi = Math.min(h.length, have - c);
      for (let k = 0; k < ch; k++) {
        let v = 0;
        for (let i = lo, j = (c + lo) * ch + k; i < hi; i++, j += ch) v += h[i] * hist[j];
        v = Math.round(v * 32767);
        out.writeInt16LE(v > 32767 ? 32767 : v < -32768 ? -32768 : v || 0, o); o += 2;
      }
    }
    f = end;
    const drop = Math.min(have, Math.max(0, f * down - half - first));
    hist = hist.slice(drop * ch); first += drop;
    let r = out;
    if (skip) { r = r.subarray(skip); skip = 0; }
    if (r.length > left) r = r.subarray(0, left);
    left -= r.length;
    return r;
  };

  let ready = first;
  for await (const c of read(p.start + first * align, p.start + stop * align - 1)) {
    rest = rest.length ? Buffer.concat([rest, c]) : Buffer.from(c.buffer, c.byteOffset, c.length);
    const n = Math.floor(rest.length / align);
    if (n < 2048 && ready + n < stop) continue;
    const next = new Float32Array(hist.length + n * ch);
    next.set(hist); decode(p, rest.subarray(0, n * align), next, hist.length);
    hist = next; rest = rest.subarray(n * align); ready += n;
    const out = make(ready);
    if (out?.length) yield out;
    if (left <= 0) return;
  }
}
