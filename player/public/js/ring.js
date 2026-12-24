// 日冕：圆盘四周的光芒、进度弧和光点。画在盖住舞台的一张画布上，圆盘内部留空给海报。
const N = 360, TAU = Math.PI * 2;
const noise = Array.from({ length: N }, (_, i) => Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453) % 1);

export class Ring {
  constructor(canvas) {
    this.c = canvas; this.x = canvas.getContext('2d');
    this.len = new Float32Array(N); this.k = 0; this.seed = 0; this.level = 0;
    this.colors = null; this.geo = null;
  }
  // 圆形：完整的日食。地平线：手机歌词页，只露出一段弧。
  resize(geo) {
    const r = this.c.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    const w = this.c.offsetWidth, h = this.c.offsetHeight;
    if (!r.width && !w) return;
    this.c.width = Math.round(w * d); this.c.height = Math.round(h * d);
    this.geo = { ...geo, w, h, d };
  }
  span() {
    const g = this.geo;
    return g.horizon ? [-Math.PI / 2 - g.half, g.half * 2] : [-Math.PI / 2, TAU];
  }
  angle(p) { const [a, s] = this.span(); return a + s * Math.min(1, Math.max(0, p)); }
  // 画布坐标换算成进度；点在圆盘里面时返回 null。
  hit(x, y) {
    const g = this.geo; if (!g) return null;
    const dx = x - g.cx, dy = y - g.cy, d = Math.hypot(dx, dy);
    if (d < g.r * (g.horizon ? 0.975 : 0.93) || d > g.r + g.max + 24) return null;
    const a = Math.atan2(dy, dx);
    if (g.horizon) return Math.min(1, Math.max(0, (a + Math.PI / 2 + g.half) / (g.half * 2)));
    return (a / TAU + 1.25) % 1;
  }
  draw(p, playing, freq, dt, still) {
    const g = this.geo, col = this.colors; if (!g || !col) return;
    const { x } = this, { cx, cy, r, max } = g;
    if (!still) this.k += playing ? dt : dt * 0.15;
    this.level += ((playing ? 1 : 0.35) - this.level) * (still ? 1 : Math.min(1, dt * 3));
    x.setTransform(g.d, 0, 0, g.d, 0, 0);
    x.clearRect(0, 0, g.w, g.h);
    const rgb = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    const [from, sweep] = this.span(), head = this.angle(p), bx = cx + r * Math.cos(head), by = cy + r * Math.sin(head);

    x.save();
    x.beginPath(); x.rect(0, 0, g.w, g.h); x.arc(cx, cy, r, 0, TAU, true); x.clip();
    const reach = g.horizon ? r + max * 2.6 : r * 1.68;
    const halo = x.createRadialGradient(cx, cy, r * 0.97, cx, cy, reach);
    halo.addColorStop(0, rgb(col.a2, 0.34)); halo.addColorStop(0.35, rgb(col.a3, 0.12)); halo.addColorStop(1, rgb(col.bg, 0));
    x.fillStyle = halo; x.fillRect(0, 0, g.w, g.h);

    const path = { dl: new Path2D(), ds: new Path2D(), ll: new Path2D(), ls: new Path2D() };
    const step = g.horizon ? (g.half * 2 + 0.36) / N : TAU / N, start = g.horizon ? from - 0.18 : from;
    for (let i = 0; i < N; i++) {
      const a = start + i * step, n = noise[i], b = g.horizon ? i / 57 : a;
      const e = Math.max(0.06, 0.45 + 0.3 * Math.sin(b * 2 + 0.6 + this.seed) + 0.2 * Math.sin(b * 5 + 1.3 + this.seed) + 0.1 * Math.sin(b * 9 - 2));
      let m;
      if (freq) {
        const side = Math.abs(i / N - 0.5) * 2;                       // 低音在下，高音在上，左右对称
        const v = freq[Math.min(freq.length - 1, Math.floor(2 + side ** 1.7 * freq.length * 0.62))] / 255;
        m = (0.22 + 0.4 * e) * (0.3 + 0.7 * n) + 0.75 * v * v * (0.45 + 0.55 * n);
      } else m = e ** 1.4 * (0.3 + 0.7 * n) * (0.76 + 0.24 * Math.sin(this.k * (3 + n * 4) + n * 20)) * 1.05;
      const want = (0.06 + m) * max * this.level;
      this.len[i] += (want - this.len[i]) * (still ? 1 : Math.min(1, dt * (want > this.len[i] ? 22 : 7)));
      const c = Math.cos(a), s = Math.sin(a), r0 = g.horizon ? r + 1 : r * 1.012 + 1;
      let L = this.len[i];
      if (g.top && s < 0) {   // 靠近顶部导航时平滑收短，不盖住文字
        const room = Math.max(5, (cy - g.top) / -s - r0);
        L = room * (1 - Math.exp(-L / room));
      }
      const lit = g.horizon ? a >= from && a <= head : i / N <= p;
      for (const [k, q] of [['l', 1], ['s', 0.45]]) {
        const P = path[(lit ? 'l' : 'd') + k];
        P.moveTo(cx + c * r0, cy + s * r0); P.lineTo(cx + c * (r0 + L * q), cy + s * (r0 + L * q));
      }
    }
    const lw = Math.max(1, Math.min(1.8, r / 170)) * (g.horizon ? 0.72 : 1);
    for (const [P, c, a, w] of [[path.dl, col.a3, 0.75, 0.8], [path.ds, col.a3, 1, 1], [path.ll, col.a2, 0.65, 0.85], [path.ls, col.a1, 1, 1.15]]) {
      x.strokeStyle = rgb(c, a); x.lineWidth = lw * w; x.stroke(P);
    }
    const glow = (R, k) => {
      const f = x.createRadialGradient(bx, by, 0, bx, by, R);
      f.addColorStop(0, rgb(col.a1, k)); f.addColorStop(0.14, rgb(col.a1, 0.75 * k)); f.addColorStop(0.34, rgb(col.a2, 0.26 * k)); f.addColorStop(0.62, rgb(col.a2, 0.07 * k)); f.addColorStop(1, rgb(col.a2, 0));
      x.fillStyle = f; x.fillRect(bx - R, by - R, R * 2, R * 2);
    };
    const R = g.horizon ? 105 : r * 0.57;
    glow(R, 0.95);
    x.restore();

    x.lineWidth = 1; x.strokeStyle = rgb(col.a3, 0.9);
    x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.stroke();
    x.lineWidth = Math.max(2, Math.min(3, r / 90)); x.strokeStyle = rgb(col.a1, 1);
    x.beginPath(); x.arc(cx, cy, r, from, Math.max(from + 0.0001, head)); x.stroke();
    glow(R * 0.2, 0.9);
    x.fillStyle = '#fffaf0'; x.beginPath(); x.arc(bx, by, g.horizon ? 5 : Math.max(4.5, r / 37), 0, TAU); x.fill();
  }
}
