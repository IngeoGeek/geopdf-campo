// Fuente de imagen del plano (PDF o foto) y caché de teselas: el plano se dibuja por partes a la
// resolución que pide el acercamiento y cada parte queda guardada en el celular.
import * as db from './db.js';

let lib;
const base = new URL('./pdfjs/', import.meta.url).href;
export function pdfjs() {
  return (lib ||= import(/* @vite-ignore */ base + 'pdf.min.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    try { m.GlobalWorkerOptions.rendererSrc = base + 'pdf.renderer.min.mjs'; } catch { /* dibuja en el hilo principal */ }
    return m;
  }).catch((e) => { lib = null; throw e; }));
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export class PdfSource {
  constructor(blob, pageIndex = 0, hidden = [], pw) { this.blob = blob; this.pw = pw; this.i = pageIndex; this.hidden = new Set(hidden); this.boxes = null; }
  async open(password) {
    if (this.page) return this;
    const lib = await pdfjs(), data = new Uint8Array(await this.blob.arrayBuffer());
    this.task = lib.getDocument({ data, password: password ?? this.pw, isEvalSupported: false, enableXfa: false, wasmUrl: base + 'wasm/', standardFontDataUrl: base + 'standard_fonts/', iccUrl: base + 'iccs/', verbosity: 0, disableWorkerRendering: PdfSource.main });
    this.pdf = await this.task.promise; this.pages = this.pdf.numPages; this.page = await this.pdf.getPage(this.i + 1);
    const v = this.page.getViewport({ scale: 1 }); this.w = v.width; this.h = v.height; return this;
  }
  async select(i) { this.i = i; this.page = await this.pdf.getPage(i + 1); const v = this.page.getViewport({ scale: 1 }); this.w = v.width; this.h = v.height; this.boxes = null; return this; }
  async layerList() {
    await this.open(); const c = await this.pdf.getOptionalContentConfig({ intent: 'display' }), out = []; const seen = new Set();
    const walk = (o, lvl) => { for (const q of o || []) { if (typeof q === 'string') { const g = c.getGroup(q); if (g && !seen.has(q)) { seen.add(q); out.push({ id: q, name: g.name || q, on: g.visible, lvl }); } } else if (q?.order) { if (q.name) out.push({ name: q.name, head: true, lvl }); walk(q.order, lvl + 1); } } };
    walk(c.getOrder?.(), 0); if (!out.length && c.getGroups) { const g = c.getGroups() || {}; for (const k in g) out.push({ id: k, name: g[k].name || k, on: g[k].visible, lvl: 0 }); }
    return out;
  }
  async config() { const c = await this.pdf.getOptionalContentConfig({ intent: 'display' }); for (const id of this.hidden) try { c.setVisibility(id, false); } catch { /* capa inexistente */ } return c; }
  // Dibuja la región [x,y,w,h] (px a escala s). Las operaciones que no tocan la región se omiten.
  async render(s, x, y, w, h, reg) {
    await this.open(); const cv = canvas(w, h), vp = this.page.getViewport({ scale: s, offsetX: -x, offsetY: -y });
    const full = x === 0 && y === 0 && w >= Math.floor(this.w * s) && h >= Math.floor(this.h * s), b = this.boxes, W = this.w * s, H = this.h * s, x0 = x / W, y0 = y / H, x1 = (x + w) / W, y1 = (y + h) / H;
    const o = { canvas: cv, viewport: vp, background: '#ffffff', annotationMode: 1 };
    if (this.hidden.size) o.optionalContentConfigPromise = this.config();
    if (full && !b && !this.hidden.size) o.recordOperations = true; else if (b && !full && !this.hidden.size) o.operationsFilter = (i) => i >= b.length || (!b.isEmpty(i) && b.minX(i) <= x1 && b.maxX(i) >= x0 && b.minY(i) <= y1 && b.maxY(i) >= y0);
    const t = this.page.render(o); reg?.(() => t.cancel()); await t.promise;
    if (o.recordOperations) this.boxes = this.page.recordedBBoxes || null;
    return cv;
  }
  async text() { await this.open(); const c = await this.page.getTextContent(), v = this.page.getViewport({ scale: 1 }), o = []; for (const t of c.items) { if (!t.str?.trim()) continue; const [a, b, , , e, f] = t.transform, p = v.convertToViewportPoint(e + (a >= 0 ? 1 : -1) * t.width / 2 * Math.abs(Math.cos(Math.atan2(b, a))), f + (t.height || 0) / 2); o.push({ s: t.str.trim(), x: p[0], y: p[1] }); } return o; }
  close() { try { this.task?.destroy(); } catch { /* ya cerrado */ } this.page = this.pdf = null; this.boxes = null; }
}
export class ImageSource {
  constructor(blob) { this.blob = blob; }
  async open() { if (this.w) return this; const b = await createImageBitmap(this.blob); this.w = b.width; this.h = b.height; b.close(); return this; }
  async render(s, x, y, w, h) { await this.open(); const cv = canvas(w, h), c = cv.getContext('2d', { alpha: false }); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); const sx = Math.max(0, Math.floor(x / s)), sy = Math.max(0, Math.floor(y / s)), sw = Math.min(this.w - sx, Math.ceil(w / s) + 1), sh = Math.min(this.h - sy, Math.ceil(h / s) + 1); if (sw > 0 && sh > 0) { const b = await createImageBitmap(this.blob, sx, sy, sw, sh); c.imageSmoothingQuality = 'high'; c.drawImage(b, sx * s - x, sy * s - y, sw * s, sh * s); b.close(); } return cv; }
  async layerList() { return []; }
  async text() { return []; }
  close() {}
}

const T = 512;
export class Tiles {
  constructor(src, id, w, h, { onchange, cfg = '', image = false }) {
    Object.assign(this, { src, id, w, h, onchange, cfg }); this.s0 = 1024 / Math.max(w, h);
    const top = image ? 1 : Math.min(9, 24000 / Math.max(w, h)); this.zmax = Math.max(0, Math.ceil(Math.log2(top / this.s0) - 0.01)); this.smax = this.s0 * 2 ** this.zmax;
    this.mem = new Map(); this.miss = new Set(); this.load = new Set(); this.want = []; this.busy = null; this.cap = (navigator.deviceMemory || 4) <= 4 ? 90 : 150; this.ms = 0; this.dead = false; this.bytes = 0;
  }
  key(z, x, y) { return `${this.id}|${this.cfg}|${z}|${x}|${y}`; }
  scale(z) { return this.s0 * 2 ** z; }
  level(px) { return Math.max(0, Math.min(this.zmax, Math.ceil(Math.log2(px * 0.82 / this.s0)))); }
  dims(z) { const s = this.scale(z); return [Math.ceil(this.w * s / T), Math.ceil(this.h * s / T)]; }
  // Pinta lo que haya para la ventana b = [x0,y0,x1,y1] (unidades de página) y encarga lo que falta.
  paint(c, b, px) {
    const z = this.level(px), s = this.scale(z), t = T / s, [nx, ny] = this.dims(z), e = 0.6 / px, want = [];
    const X0 = Math.max(0, Math.floor(b[0] / t)), Y0 = Math.max(0, Math.floor(b[1] / t)), X1 = Math.min(nx - 1, Math.floor(b[2] / t)), Y1 = Math.min(ny - 1, Math.floor(b[3] / t)), mx = (X0 + X1) / 2, my = (Y0 + Y1) / 2;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; let all = true;
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      const k = this.key(z, x, y), m = this.hit(k);
      if (m) { c.drawImage(m.b, x * t, y * t, m.w / s + e, m.h / s + e); continue; }
      all = false; want.push({ z, x, y, k, d: Math.hypot(x - mx, y - my) });
      for (let q = z - 1; q >= 0; q--) { const f = 2 ** (z - q), px_ = Math.floor(x / f), py_ = Math.floor(y / f), a = this.hit(this.key(q, px_, py_)); if (!a) continue; const u = T / f, sx = (x - px_ * f) * u, sy = (y - py_ * f) * u, sw = Math.min(u, a.w - sx), sh = Math.min(u, a.h - sy); if (sw > 0 && sh > 0) c.drawImage(a.b, sx, sy, sw, sh, x * t, y * t, sw * f / s + e, sh * f / s + e); break; }
    }
    this.want = want.sort((a, b_) => a.d - b_.d); this.z = z; if (want.length) this.pump(); return all;
  }
  hit(k) { const m = this.mem.get(k); if (m) { this.mem.delete(k); this.mem.set(k, m); } return m; }
  keep(k, b) { const o = this.mem.get(k); if (o) o.b.close?.(); this.mem.set(k, { b, w: b.width, h: b.height }); while (this.mem.size > this.cap) { const [f, v] = this.mem.entries().next().value; this.mem.delete(f); v.b.close?.(); } }
  async pump() {
    if (this.dead) return;
    // 1) Lo que ya está guardado en el celular
    for (const w of this.want) if (!this.mem.has(w.k) && !this.miss.has(w.k) && !this.load.has(w.k)) {
      this.load.add(w.k);
      db.get('tiles', w.k).then(async (v) => { if (this.dead) return; if (v) { this.keep(w.k, await createImageBitmap(v)); this.onchange?.(); } else { this.miss.add(w.k); this.draw(); } }).catch(() => { this.miss.add(w.k); this.draw(); }).finally(() => this.load.delete(w.k));
    }
    this.draw();
  }
  // 2) Lo que toca dibujar desde el original, por bloques de 2×2 a 4×4 teselas
  async draw() {
    if (this.dead) return;
    if (this.busy) { const b = this.busy; if (b.z !== this.z && !b.keep && this.want.length && b.cancel) { b.cancel(); } return; }
    const w = this.want.find((q) => this.miss.has(q.k) && !this.mem.has(q.k)); if (!w) return;
    const n = w.z === 0 ? 8 : this.ms > 2500 ? 2 : 4; await this.block(w.z, Math.floor(w.x / n) * n, Math.floor(w.y / n) * n, n);
    if (!this.dead) { this.onchange?.(); setTimeout(() => this.draw(), 0); }
  }
  async block(z, bx, by, n, keep) {
    const s = this.scale(z), W = Math.ceil(this.w * s), H = Math.ceil(this.h * s), x = bx * T, y = by * T, w = Math.min(n * T, W - x), h = Math.min(n * T, H - y), job = (this.busy = { z, keep, cancel: null });
    const t0 = performance.now();
    try {
      const cv = await this.src.render(s, x, y, w, h, (c) => { job.cancel = c; }); this.ms = this.ms ? this.ms * 0.5 + (performance.now() - t0) * 0.5 : performance.now() - t0; if (this.dead) return;
      const jobs = [];
      for (let j = 0; j * T < h; j++) for (let i = 0; i * T < w; i++) {
        const k = this.key(z, bx + i, by + j), tw = Math.min(T, w - i * T), th = Math.min(T, h - j * T);
        jobs.push(createImageBitmap(cv, i * T, j * T, tw, th).then((b) => { if (this.dead) return b.close(); if (!keep) this.keep(k, b); this.miss.delete(k); return this.store(k, cv, i * T, j * T, tw, th).then(() => { if (keep) b.close(); }); }));
      }
      await Promise.all(jobs.map((j) => j.catch(() => {}))); cv.width = cv.height = 0; job.ok = true;
    } catch (e) { if (e?.name !== 'RenderingCancelledException') { console.error(e); this.err = e; this.want.forEach((q) => this.miss.delete(q.k)); this.onerror?.(e); } } finally { this.busy = null; }
    return job.ok;
  }
  async store(k, cv, x, y, w, h) {
    const c = canvas(w, h); c.getContext('2d', { alpha: false }).drawImage(cv, x, y, w, h, 0, 0, w, h);
    const b = await new Promise((r) => c.toBlob(r, 'image/webp', 0.9)); if (!b || this.dead) return; this.bytes += b.size; await db.put('tiles', b, k).catch((e) => { if (db.isFull(e)) this.full = true; });
  }
  // Deja todo el plano listo hasta el nivel indicado (para salir a campo).
  async prepare(z1, onstep, signal) {
    const todo = []; for (let z = 0; z <= z1; z++) { const [nx, ny] = this.dims(z); for (let y = 0; y < ny; y += 4) for (let x = 0; x < nx; x += 4) todo.push([z, x, y]); }
    const have = new Set(await db.keys('tiles', db.prefix(`${this.id}|${this.cfg}|`))); let i = 0;
    for (const [z, x, y] of todo) { if (signal.stop || this.dead) return false; const [nx, ny] = this.dims(z); let ok = true; for (let b = y; b < Math.min(ny, y + 4); b++) for (let a = x; a < Math.min(nx, x + 4); a++) if (!have.has(this.key(z, a, b))) ok = false; if (!ok) { while (this.busy) await new Promise((r) => setTimeout(r, 60)); await this.block(z, x, y, 4, true); } onstep(++i, todo.length); await new Promise((r) => setTimeout(r)); }
    this.miss.clear(); return true;
  }
  close() { this.dead = true; this.busy?.cancel?.(); for (const m of this.mem.values()) m.b.close?.(); this.mem.clear(); this.src.close(); }
}
