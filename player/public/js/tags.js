// 读取本地音乐自带的歌名、歌手、封面、歌词。支持 MP3（ID3v2）和 FLAC，其余格式从文件名猜。
const dec = (b, enc) => new TextDecoder(enc).decode(b).replace(/\0+$/, '');
function id3Text(b) {
  const e = b[0], d = b.subarray(1);
  if (e === 1) return dec(d.subarray(2), d[0] === 0xfe ? 'utf-16be' : 'utf-16le');
  if (e === 2) return dec(d, 'utf-16be');
  if (e === 3) return dec(d, 'utf-8');
  // 老的中文歌常把 GBK 标成 Latin-1。
  return d.some((x) => x > 127) ? dec(d, 'gbk') : dec(d, 'latin1');
}
const endOf = (b, i, wide) => {
  if (!wide) { while (i < b.length && b[i]) i++; return [i, i + 1]; }
  while (i + 1 < b.length && (b[i] || b[i + 1])) i += 2;
  return [i, i + 2];
};
const sync = (b, i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

export function parseId3(b) {
  const out = {}, v = b[3], end = Math.min(b.length, 10 + sync(b, 6)), old = v === 2;
  let i = 10;
  if (b[5] & 0x40 && !old) i += v === 4 ? sync(b, 10) : u32(b, 10) + 4;
  const head = old ? 6 : 10;
  while (i + head < end && b[i]) {
    const id = String.fromCharCode(...b.subarray(i, i + (old ? 3 : 4)));
    const size = old ? (b[i + 3] << 16) | (b[i + 4] << 8) | b[i + 5] : v === 4 ? sync(b, i + 4) : u32(b, i + 4);
    if (!size || i + head + size > end) break;
    const f = b.subarray(i + head, i + head + size);
    if (id === 'TIT2' || id === 'TT2') out.name = id3Text(f);
    else if (id === 'TPE1' || id === 'TP1') out.artist = id3Text(f).replace(/\0/g, ' / ');
    else if (id === 'TALB' || id === 'TAL') out.album = id3Text(f);
    else if ((id === 'APIC' || id === 'PIC') && !out.cover) {
      let p, mime = 'image/jpeg';
      if (old) p = 4; else { const [a, n] = endOf(f, 1, false); mime = dec(f.subarray(1, a), 'latin1') || mime; p = n; }
      const [, n] = endOf(f, p + 1, f[0] === 1 || f[0] === 2);
      out.cover = new Blob([f.slice(n)], { type: mime.includes('/') ? mime : 'image/' + mime.toLowerCase() });
    } else if (id === 'USLT' || id === 'ULT') {
      const [, n] = endOf(f, 4, f[0] === 1 || f[0] === 2);
      let t = f.subarray(n);
      const bom = t[0] === 0xff || t[0] === 0xfe;
      out.lrc = f[0] === 1 && !bom ? dec(t, 'utf-16le') : id3Text(new Uint8Array([f[0], ...t]));
    }
    i += head + size;
  }
  return out;
}
export function parseFlac(b) {
  const out = {}, le = (i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
  let i = 4;
  while (i + 4 <= b.length) {
    const type = b[i] & 127, last = b[i] & 128, size = (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3], s = i + 4;
    if (s + size > b.length) break;
    if (type === 4) {
      let p = s + 4 + le(s), n = le(p); p += 4;
      while (n-- > 0 && p < s + size) {
        const len = le(p), t = dec(b.subarray(p + 4, p + 4 + len), 'utf-8'), eq = t.indexOf('=');
        const k = t.slice(0, eq).toUpperCase(), val = t.slice(eq + 1);
        if (k === 'TITLE') out.name = val;
        else if (k === 'ARTIST') out.artist = out.artist ? out.artist + ' / ' + val : val;
        else if (k === 'ALBUM') out.album = val;
        else if (k === 'LYRICS' || k === 'UNSYNCEDLYRICS') out.lrc = val;
        p += 4 + len;
      }
    } else if (type === 6 && !out.cover) {
      let p = s + 4; const m = u32(b, p); const mime = dec(b.subarray(p + 4, p + 4 + m), 'latin1'); p += 4 + m;
      p += 4 + u32(b, p) + 16; const len = u32(b, p);
      out.cover = new Blob([b.slice(p + 4, p + 4 + len)], { type: mime });
    }
    i = s + size;
    if (last) break;
  }
  return out;
}
export function fromFileName(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/^\d{1,3}[.\s_-]+(?=\S)/, '').trim();
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(base) || /^([^-]+)-([^-]+)$/.exec(base);
  return m ? { artist: m[1].trim(), name: m[2].trim() } : { artist: '', name: base || name };
}
export async function readTags(file) {
  let t = {};
  try {
    const h = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) t = parseId3(new Uint8Array(await file.slice(0, 10 + sync(h, 6)).arrayBuffer()));
    else if (dec(h.subarray(0, 4), 'latin1') === 'fLaC') t = parseFlac(new Uint8Array(await file.slice(0, 16 << 20).arrayBuffer()));
  } catch { /* 标签坏了不影响播放 */ }
  const g = fromFileName(file.name);
  return { name: t.name?.trim() || g.name, artist: t.artist?.trim() || g.artist, album: t.album?.trim() || '', cover: t.cover?.size > 100 ? t.cover : null, lrc: t.lrc || '' };
}
