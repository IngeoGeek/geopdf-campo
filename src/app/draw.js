// Dibujo sobre el plano: puntos, símbolos de rumbo y buzamiento, recorridos, mediciones, posición, destino y escala.
import { paths } from './ui.js';
import { typeOf } from '../core/types.js';
import { text, tape, FONT, CARD } from './tape.js';
export { text, tape, FONT, CARD };
export const COL = { pos: '#0A5CFF', dest: '#B5126F', track: '#E85D00', meas: '#6B3FA0', north: '#D21F3C' };
const D = Math.PI / 180, P2 = new Map(), glyph = (n) => { let p = P2.get(n); if (!p) P2.set(n, (p = new Path2D(paths[n] || ''))); return p; };
// Línea en coordenadas de página (Float64Array [x0,y0,x1,y1…]) con cortes por tramo
export function poly(c, v, a, { color, w = 4, casing = 'rgba(255,255,255,.92)', cw = 3, dash, fill, close, seg = [0] }) {
  c.lineJoin = c.lineCap = 'round'; c.beginPath(); const n = a.length / 2; let px = NaN, py = NaN;
  for (let i = 0; i < n; i++) { const [x, y] = v.xy(a[2 * i], a[2 * i + 1]); if (seg.includes(i)) { c.moveTo(x, y); px = x; py = y; continue; } if (i < n - 1 && !seg.includes(i + 1) && Math.abs(x - px) + Math.abs(y - py) < 1.6) continue; c.lineTo(x, y); px = x; py = y; }
  if (close) c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); }
  if (casing) { c.strokeStyle = casing; c.lineWidth = w + cw; c.stroke(); } if (dash) c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = w; c.stroke(); c.setLineDash([]);
}
export function marker(c, x, y, type, { sel, small } = {}) {
  const t = typeOf(type), r = small ? 6 : sel ? 16 : 13; c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = t.color; c.fill(); c.lineWidth = sel ? 3.5 : 2.5; c.strokeStyle = '#fff'; c.stroke(); c.beginPath(); c.arc(x, y, r + (sel ? 2 : 1.4), 0, 7); c.lineWidth = 1; c.strokeStyle = sel ? '#0E2127' : 'rgba(14,33,39,.45)'; c.stroke();
  if (small) return; const s = (sel ? 17 : 14) / 24; c.save(); c.translate(x - 12 * s, y - 12 * s); c.scale(s, s); c.strokeStyle = '#fff'; c.lineWidth = 2.3; c.lineCap = c.lineJoin = 'round'; c.stroke(glyph(t.icon)); c.restore();
}
// Símbolo de rumbo y buzamiento (o de línea). `up` = ángulo en pantalla del norte verdadero.
export function struct(c, x, y, st, up, { sel } = {}) {
  c.save(); c.translate(x, y); c.lineCap = 'round'; const go = (fn) => { for (const [w, k] of [[7, '#fff'], [sel ? 4 : 3, '#0E2127']]) { c.lineWidth = w; c.strokeStyle = k; c.beginPath(); fn(); c.stroke(); } }; let nx, ny, v;
  if (st.k === 'linea') { const a = (st.trend + up) * D; c.rotate(a); go(() => { c.moveTo(0, 8); c.lineTo(0, -20); c.moveTo(-5, -13); c.lineTo(0, -20); c.lineTo(5, -13); }); c.rotate(-a); nx = Math.sin(a) * 31; ny = -Math.cos(a) * 31; v = st.plunge; } else {
    const a = (st.dir + up) * D; c.rotate(a); if (st.dip < 3) go(() => { c.moveTo(-10, 0); c.lineTo(10, 0); c.moveTo(0, -10); c.lineTo(0, 10); c.moveTo(6, 0); c.arc(0, 0, 6, 0, 7); }); else go(() => { c.moveTo(-15, 0); c.lineTo(15, 0); c.moveTo(0, st.dip > 86 ? 7 : 0); c.lineTo(0, st.dip > 86 ? -7 : -9); }); c.rotate(-a); nx = Math.sin(a) * 20; ny = -Math.cos(a) * 20; v = st.dip;
  }
  text(c, String(Math.round(v)), nx, ny, { size: 13 }); c.restore();
}
export function position(c, x, y, { r, hdg, stale, t = 0 }) {
  const k = stale ? '#5C6B70' : COL.pos; if (r > 17) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = stale ? 'rgba(92,107,112,.10)' : 'rgba(10,92,255,.11)'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = stale ? 'rgba(92,107,112,.6)' : 'rgba(10,92,255,.55)'; c.stroke(); }
  c.save(); c.translate(x, y); c.lineJoin = 'round';
  if (hdg !== null && hdg !== undefined) { c.rotate(hdg * D); c.beginPath(); c.moveTo(0, -21); c.lineTo(13.5, 14); c.lineTo(0, 7); c.lineTo(-13.5, 14); c.closePath(); c.lineWidth = 7; c.strokeStyle = 'rgba(14,33,39,.35)'; c.stroke(); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = k; c.fill(); c.beginPath(); c.moveTo(0, -21); c.lineTo(0, 7); c.lineTo(-13.5, 14); c.closePath(); c.fillStyle = 'rgba(255,255,255,.22)'; c.fill(); } else { c.beginPath(); c.arc(0, 0, 9, 0, 7); c.lineWidth = 6; c.strokeStyle = 'rgba(14,33,39,.35)'; c.stroke(); c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = k; c.fill(); }
  c.restore();
}
export function target(c, x, y) { c.save(); c.translate(x, y); c.lineJoin = 'round'; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-4, -10, -12, -14, -12, -23); c.arc(0, -23, 12, Math.PI, 0); c.bezierCurveTo(12, -14, 4, -10, 0, 0); c.closePath(); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = COL.dest; c.fill(); c.beginPath(); c.arc(0, -23, 4.5, 0, 7); c.fillStyle = '#fff'; c.fill(); c.restore(); }
export function cross(c, x, y) { for (const [w, k] of [[5, 'rgba(255,255,255,.9)'], [2, '#0E2127']]) { c.lineWidth = w; c.strokeStyle = k; c.lineCap = 'round'; c.beginPath(); for (const [a, b] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) { c.moveTo(x + a * 6, y + b * 6); c.lineTo(x + a * 17, y + b * 17); } c.stroke(); } c.beginPath(); c.arc(x, y, 1.7, 0, 7); c.fillStyle = COL.north; c.fill(); }
export function vertex(c, x, y, on) { c.beginPath(); c.arc(x, y, on ? 9 : 7, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 3; c.strokeStyle = COL.meas; c.stroke(); }
// Flecha en el borde hacia algo que está fuera de la pantalla
export function edge(c, v, x, y, color, inset) { const X = v.ox, Y = v.oy, dx = x - X, dy = y - Y, a = (v.W - v.pad.r - v.pad.l) / 2 - 24, b0 = Y - inset.t, b1 = v.H - inset.b - Y, k = Math.min(a / Math.abs(dx || 1e-9), (dy < 0 ? b0 : b1) / Math.abs(dy || 1e-9)); if (k >= 1) return false; c.save(); c.translate(X + dx * k, Y + dy * k); c.rotate(Math.atan2(dx, -dy)); c.beginPath(); c.moveTo(0, -13); c.lineTo(10, 9); c.lineTo(0, 4); c.lineTo(-10, 9); c.closePath(); c.lineWidth = 5; c.strokeStyle = '#fff'; c.lineJoin = 'round'; c.stroke(); c.fillStyle = color; c.fill(); c.restore(); return true; }
export function scalebar(c, x, y, mpp) {
  let m = 110 * mpp; const p = 10 ** Math.floor(Math.log10(m)), q = m / p; m = (q >= 5 ? 5 : q >= 2 ? 2 : 1) * p; const w = m / mpp, s = m >= 1000 ? `${m / 1000} km` : m >= 1 ? `${m} m` : `${Math.round(m * 100)} cm`;
  for (const [lw, k] of [[5.5, 'rgba(255,255,255,.92)'], [2.2, '#0E2127']]) { c.lineWidth = lw; c.strokeStyle = k; c.lineCap = 'butt'; c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y - 7); c.stroke(); } text(c, s, x + w / 2, y - 9, { size: 12 });
}
