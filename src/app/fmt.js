import { num } from '../core/crs.js';
export const dist = (m) => (!Number.isFinite(m) ? '—' : m < 10 ? `${num(m, 1)} m` : m < 1000 ? `${num(m, 0)} m` : m < 100000 ? `${num(m / 1000, 2)} km` : `${num(m / 1000, 0)} km`);
export const area = (a) => (a < 10000 ? `${num(a, a < 100 ? 1 : 0)} m²` : `${num(a / 1e4, a < 1e6 ? 3 : 1)} ha`);
export const az = (d) => `${String(Math.round(((d % 360) + 360) % 360) % 360).padStart(3, '0')}°`;
export const time = (ms) => { const s = Math.floor(ms / 1000), p = (n) => String(n).padStart(2, '0'); return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
export const ago = (t) => { const s = (Date.now() - t) / 1000; return s < 60 ? 'hace un momento' : s < 3600 ? `hace ${Math.round(s / 60)} min` : s < 86400 ? `hace ${Math.round(s / 3600)} h` : new Date(t).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }); };
export const day = (t) => new Date(t).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const size = (b) => (b > 1e9 ? `${num(b / 1e9, 1)} GB` : b > 1e6 ? `${num(b / 1e6, b > 1e8 ? 0 : 1)} MB` : `${num(b / 1e3, 0)} kB`);
export const scale = (s) => { if (!s) return ''; const p = 10 ** Math.max(0, Math.floor(Math.log10(s)) - 2); return '1:' + num(Math.round(s / p) * p, 0); };
// Un PDF tiene escala de impresión; en una imagen lo que dice algo es el tamaño del píxel en el terreno.
export const res = (m, f) => { if (!f?.scale) return ''; if (m.type !== 'image') return scale(f.scale); const p = f.scale * 0.0254 / 72; return `${num(p, p < 1 ? 2 : p < 10 ? 1 : 0)} m por píxel`; };
export const m1 = (v) => `${num(v, 0)} m`;
export const fileName = (s) => s.normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'GeoPDF Campo';
