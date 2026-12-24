// Vista del plano: mover, acercar y girar con los dedos; dibuja teselas y encima lo que pidan las capas.
const D = Math.PI / 180;
const mod = (a) => ((a % 360) + 360) % 360, dif = (a, b) => ((a - b + 540) % 360 + 360) % 360 - 180;
const ease = (t) => 1 - (1 - t) ** 3;

export class View {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d', { alpha: false }); Object.assign(this, { cx: 0, cy: 0, k: 1, rot: 0, W: 0, H: 0, dpr: 1, pw: 1, ph: 1, kmin: 0.01, kmax: 50, tiles: null, bg: '#ccd5d3', fast: false, pad: { t: 0, r: 0, b: 0, l: 0 } });
    this.over = []; this.cb = {}; this.anim = null; this.req = 0; this.vel = null;
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(cv); this.resize(); this.bind();
  }
  on(n, f) { this.cb[n] = f; return this; }
  emit(n, ...a) { return this.cb[n]?.(...a); }
  resize() { const r = this.cv.getBoundingClientRect(); if (!r.width) return; this.dpr = Math.min(3, window.devicePixelRatio || 1); this.W = r.width; this.H = r.height; this.cv.width = Math.round(r.width * this.dpr); this.cv.height = Math.round(r.height * this.dpr); this.draw(); }
  get ox() { return (this.W + this.pad.l - this.pad.r) / 2; }
  get oy() { return (this.H + this.pad.t - this.pad.b) / 2; }
  setPad(p) { this.pad = { ...this.pad, ...p }; this.draw(); }
  page(w, h, tiles) { this.pw = w; this.ph = h; this.tiles = tiles; this.kmax = tiles.smax * 3.2 / Math.max(1, this.dpr / 1.5); this.kmin = Math.min(this.W / w, this.H / h) * 0.45; }
  xy(x, y) { const c = Math.cos(this.rot * D), s = Math.sin(this.rot * D), a = (x - this.cx) * this.k, b = (y - this.cy) * this.k; return [this.ox + a * c - b * s, this.oy + a * s + b * c]; }
  inv(X, Y) { const c = Math.cos(this.rot * D), s = Math.sin(this.rot * D), a = X - this.ox, b = Y - this.oy; return [this.cx + (a * c + b * s) / this.k, this.cy + (b * c - a * s) / this.k]; }
  // Encierra la ventana visible en unidades de página
  bounds() { const p = [[0, 0], [this.W, 0], [this.W, this.H], [0, this.H]].map((q) => this.inv(...q)); return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))]; }
  clamp() { this.k = Math.max(this.kmin, Math.min(this.kmax, this.k)); this.cx = Math.max(-this.pw * 0.1, Math.min(this.pw * 1.1, this.cx)); this.cy = Math.max(-this.ph * 0.1, Math.min(this.ph * 1.1, this.cy)); }
  fit(b = [0, 0, this.pw, this.ph], { rot = this.rot, ms = 0, m = 14 } = {}) {
    const c = Math.abs(Math.cos(rot * D)), s = Math.abs(Math.sin(rot * D)), w = Math.max(1e-6, b[2] - b[0]), h = Math.max(1e-6, b[3] - b[1]), W = this.W - this.pad.l - this.pad.r - 2 * m, H = this.H - this.pad.t - this.pad.b - 2 * m;
    this.go({ cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, k: Math.min(W / (w * c + h * s), H / (w * s + h * c)), rot }, ms);
  }
  go(to, ms = 320) {
    const a = { cx: this.cx, cy: this.cy, k: this.k, rot: this.rot }, z = { ...a, ...to }; z.k = Math.max(this.kmin, Math.min(this.kmax, z.k)); this.vel = null;
    if (!ms || matchMedia('(prefers-reduced-motion: reduce)').matches) { Object.assign(this, z); this.anim = null; this.clamp(); this.draw(); return; }
    this.anim = { a, z, d: dif(z.rot, a.rot), t0: performance.now(), ms }; this.draw();
  }
  zoom(f, X = this.ox, Y = this.oy, ms = 0) { const p = this.inv(X, Y), k = Math.max(this.kmin, Math.min(this.kmax, this.k * f)), r = this.k / k; const to = { k, cx: p[0] + (this.cx - p[0]) * r, cy: p[1] + (this.cy - p[1]) * r }; if (ms) this.go(to, ms); else { Object.assign(this, to); this.clamp(); this.draw(); } }
  draw() { if (!this.req) this.req = requestAnimationFrame((t) => { this.req = 0; this.frame(t); }); }
  frame(now) {
    const { c, dpr } = this;
    if (this.anim) { const n = this.anim, u = Math.min(1, (performance.now() - n.t0) / n.ms), e = ease(u); this.k = n.a.k * (n.z.k / n.a.k) ** e; this.cx = n.a.cx + (n.z.cx - n.a.cx) * e; this.cy = n.a.cy + (n.z.cy - n.a.cy) * e; this.rot = mod(n.a.rot + n.d * e); if (u >= 1) this.anim = null; else this.draw(); this.emit('move'); }
    if (this.vel) { const dt = Math.min(40, now - (this.vel.t || now)); this.vel.t = now; this.shift(this.vel.x * dt, this.vel.y * dt); const q = 0.994 ** dt; this.vel.x *= q; this.vel.y *= q; if (Math.hypot(this.vel.x, this.vel.y) < 0.02) this.vel = null; else this.draw(); }
    this.emit('frame', now);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = this.bg; c.fillRect(0, 0, this.cv.width, this.cv.height); if (!this.tiles) return;
    const s = Math.sin(this.rot * D) * this.k * dpr, q = Math.cos(this.rot * D) * this.k * dpr; c.setTransform(q, s, -s, q, this.ox * dpr - this.cx * q + this.cy * s, this.oy * dpr - this.cx * s - this.cy * q);
    c.fillStyle = '#fff'; c.fillRect(0, 0, this.pw, this.ph); c.save(); c.beginPath(); c.rect(0, 0, this.pw, this.ph); c.clip(); this.sharp = this.tiles.paint(c, this.bounds(), this.k * dpr); c.restore();
    c.setTransform(dpr, 0, 0, dpr, 0, 0); for (const f of this.over) { c.save(); f(c, this); c.restore(); }
  }
  shift(dx, dy) { const c = Math.cos(this.rot * D), s = Math.sin(this.rot * D); this.cx -= (dx * c + dy * s) / this.k; this.cy -= (dy * c - dx * s) / this.k; this.clamp(); this.emit('move'); }
  bind() {
    const P = new Map(), cv = this.cv; let g = null, tap = null, last = null, hold = 0, tapT = 0; const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const two = () => { const [a, b] = [...P.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(b[0] - a[0], b[1] - a[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]) / D }; };
    const start2 = () => { const q = two(); g = { q, p: this.inv(q.x, q.y), k: this.k, rot: this.rot, tw: 0, turning: false }; };
    cv.addEventListener('pointerdown', (e) => {
      if (e.button) return; try { cv.setPointerCapture(e.pointerId); } catch { /* puntero sintético */ } P.set(e.pointerId, at(e)); this.vel = null; this.anim = null; clearTimeout(hold);
      if (P.size === 1) { const p = at(e); tap = { p, t: e.timeStamp, ok: true }; last = [{ p, t: e.timeStamp }]; hold = setTimeout(() => { if (tap?.ok && P.size === 1) { tap.ok = false; this.emit('hold', p); } }, 520); } else { if (tap) tap.ok = false; if (P.size === 2) { start2(); this.emit('grab', 2); } }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!P.has(e.pointerId)) return; const p = at(e), o = P.get(e.pointerId); P.set(e.pointerId, p);
      if (P.size === 1) { if (tap?.ok && Math.hypot(p[0] - tap.p[0], p[1] - tap.p[1]) < 9) return; if (tap?.ok) { tap.ok = false; clearTimeout(hold); this.emit('grab', 1); } if (this.emit('drag', p, o)) return; this.shift(p[0] - o[0], p[1] - o[1]); last.push({ p, t: e.timeStamp }); if (last.length > 6) last.shift(); this.draw(); } else if (P.size === 2 && g) {
        const q = two(), w = dif(q.a, g.q.a); if (!g.turning && Math.abs(w) > 14) { g.turning = true; g.tw = w; }
        this.k = Math.max(this.kmin, Math.min(this.kmax, g.k * q.d / Math.max(20, g.q.d))); if (g.turning && this.emit('turn') !== false) this.rot = mod(g.rot + dif(q.a - g.tw, g.q.a));
        const c = Math.cos(this.rot * D), s = Math.sin(this.rot * D), a = (this.lockCenter ? 0 : q.x - this.ox), b = (this.lockCenter ? 0 : q.y - this.oy); if (!this.lockCenter) { this.cx = g.p[0] - (a * c + b * s) / this.k; this.cy = g.p[1] - (b * c - a * s) / this.k; } this.clamp(); this.emit('move'); this.draw();
      }
    });
    const up = (e) => {
      if (!P.has(e.pointerId)) return; const p = at(e); P.delete(e.pointerId); clearTimeout(hold);
      if (P.size === 1) { g = null; last = [{ p: [...P.values()][0], t: e.timeStamp }]; return; }
      if (P.size) return; g = null;
      if (tap?.ok && e.type === 'pointerup' && e.timeStamp - tap.t < 480) {
        if (this.fast) { this.emit('tap', p); return; }
        if (this.dbl && e.timeStamp - this.dbl.t < 320 && Math.hypot(p[0] - this.dbl.p[0], p[1] - this.dbl.p[1]) < 34) { clearTimeout(tapT); this.dbl = null; this.zoom(2, this.lockCenter ? this.ox : p[0], this.lockCenter ? this.oy : p[1], 240); } else { this.dbl = { t: e.timeStamp, p }; clearTimeout(tapT); tapT = setTimeout(() => this.emit('tap', p), 240); }
      } else if (last?.length > 2 && !tap?.ok) { const a = last[0], z = last.at(-1), dt = z.t - a.t; if (e.timeStamp - z.t < 60 && dt > 0) { const v = { x: (z.p[0] - a.p[0]) / dt, y: (z.p[1] - a.p[1]) / dt }; if (Math.hypot(v.x, v.y) > 0.25 && !this.cb.drag) { this.vel = v; this.draw(); } } }
      this.emit('rest');
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = at(e); this.emit('grab', 2); this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), ...(this.lockCenter ? [this.ox, this.oy] : p)); this.emit('move'); }, { passive: false });
    cv.addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.pointerType === 'mouse' || e.pointerType === undefined) this.emit('hold', at(e)); });
    cv.addEventListener('keydown', (e) => { const m = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key]; if (m) { this.emit('grab', 1); this.shift(...m); this.draw(); e.preventDefault(); } else if (e.key === '+' || e.key === '=') this.zoom(1.5, this.ox, this.oy, 180); else if (e.key === '-') this.zoom(1 / 1.5, this.ox, this.oy, 180); });
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.req); this.tiles?.close(); this.tiles = null; }
}
