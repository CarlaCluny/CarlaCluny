// 解析 LRC 歌词，并按竖排版面分页。
export function parseLrc(src) {
  const lines = [], plain = [];
  const offset = Number(/\[offset:\s*([+-]?\d+)/i.exec(src)?.[1] || 0) / 1000;
  for (const raw of String(src || '').split(/\r?\n/)) {
    const times = [...raw.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    const text = raw.replace(/\[[^\]]*\]/g, '').replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
    if (!text || text === '//') continue;
    if (!times.length) { if (!/^\s*\[/.test(raw)) plain.push(text); continue; }
    for (const [, m, s, f] of times) lines.push({ t: Math.max(0, +m * 60 + +s + (f ? +`0.${f}` : 0) - offset), text });
  }
  if (lines.length) return { timed: true, lines: lines.sort((a, b) => a.t - b.t) };
  return { timed: false, lines: plain.map((text) => ({ t: 0, text })) };
}
export const width = (s) => [...s].reduce((n, c) => n + (c.codePointAt(0) < 0x2e80 ? 0.55 : 1), 0);
// 每页最多 cols 列，每列最多 cap 个字；长句会占两列以上。
export function paginate(lines, cols, cap) {
  const pages = [];
  let page = [], used = 0;
  lines.forEach((l, i) => {
    const need = Math.min(cols, Math.ceil(width(l.text) / cap) || 1);
    if (page.length && used + need > cols) { pages.push(page); page = []; used = 0; }
    page.push(i); used += need;
  });
  if (page.length) pages.push(page);
  return pages;
}
export function lineAt(lines, t) {
  let i = -1;
  while (i + 1 < lines.length && lines[i + 1].t <= t + 0.15) i++;
  return i;
}
