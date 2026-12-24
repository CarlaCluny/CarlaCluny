// 从海报取主色，生成整套配色。明暗固定，只有色相和浓淡跟着海报走，文字才总能看清。
export const GOLD = { h: 38, s: 0.72 };
const KEYS = ['a1', 'a2', 'a3', 'bg', 'glow', 'mut', 'ink', 'btn'];

export function hsl(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
}
export function luminance([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
// 蓝和紫同样的明度看起来更暗，所以按实际亮度往上补。
function lift(h, s, l, target) {
  let c = hsl(h, s, l);
  while (luminance(c) < target && l < 0.97) { l += 0.01; c = hsl(h, s, l); }
  return c;
}
export function palette({ h, s }) {
  return {
    a1: lift(h, Math.min(1, s * 1.3), 0.88, 0.72),
    a2: lift(h, Math.min(1, s * 1.25), 0.58, 0.25),
    a3: hsl(h, s * 0.72, 0.35),
    bg: hsl(h, s * 0.6, 0.022),
    glow: hsl(h, s * 0.95, 0.12),
    mut: lift(h, s * 0.45, 0.66, 0.36),
    ink: lift(h, s * 0.8, 0.93, 0.8),
    btn: lift(h, Math.min(1, s * 1.25), 0.75, 0.5),
  };
}
export const css = (c) => `rgb(${c.join(',')})`;
export function applyPalette(p) {
  for (const k of KEYS) document.documentElement.style.setProperty('--' + k, css(p[k]));
}

// 主色 = 面积和鲜艳程度综合最高的色相。几乎没有颜色的黑白海报用银灰。
export function mainTone(px) {
  const bins = Array.from({ length: 36 }, () => ({ w: 0, x: 0, y: 0, s: 0 }));
  let seen = 0, colored = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    seen++;
    if (max < 0.12 || d < 0.05) continue;
    const l = (max + min) / 2, s = d / (1 - Math.abs(2 * l - 1) || 1);
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    // 肤色几乎每张人像都有，降低它的份量，免得所有海报都变成橙色。
    const skin = h > 8 && h < 42 && s < 0.62 && l > 0.3 && l < 0.85 ? 0.35 : 1;
    const w = d * (0.4 + max) * skin, a = (h * Math.PI) / 180, k = bins[Math.floor(h / 10) % 36];
    k.w += w; k.x += Math.cos(a) * w; k.y += Math.sin(a) * w; k.s += s * w;
    colored += w;
  }
  if (!seen || colored / seen < 0.02) return { h: 40, s: 0.05 };
  let best = 0, top = -1;
  for (let i = 0; i < 36; i++) {
    const w = bins[i].w + 0.6 * (bins[(i + 1) % 36].w + bins[(i + 35) % 36].w);
    if (w > top) { top = w; best = i; }
  }
  const near = [bins[best], bins[(best + 1) % 36], bins[(best + 35) % 36]];
  const sum = (k) => near.reduce((a, b) => a + b[k], 0);
  const h = (Math.atan2(sum('y'), sum('x')) * 180 / Math.PI + 360) % 360;
  return { h: Math.round(h), s: Math.round(Math.max(0.3, Math.min(0.85, sum('s') / sum('w'))) * 100) / 100 };
}
export function toneOfImage(img) {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, 48, 48);
  return mainTone(x.getImageData(0, 0, 48, 48).data);
}
