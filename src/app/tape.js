// Cinta de rumbo y texto con halo: los usan el plano y la portada.
export const FONT = 'B612, "Segoe UI", Roboto, sans-serif';

export function text(c, s, x, y, { size = 12.5, bold = true, color = '#0E2127', halo = '#fff', w = 3.5, align = 'center', base = 'middle' } = {}) {
  c.font = `${bold ? 700 : 400} ${size}px ${FONT}`; c.textAlign = align; c.textBaseline = base; c.lineJoin = 'round'; if (halo) { c.strokeStyle = halo; c.lineWidth = w; c.strokeText(s, x, y); } c.fillStyle = color; c.fillText(s, x, y);
}

// ── Cinta de azimut: rosa graduada desplegada, con el rumbo en el centro.
const CARD = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
export function tape(cv, { h, dest, theme, live = true }) {
  const dpr = Math.min(3, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (!W) return; if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const c = cv.getContext('2d'), X = W / 2, k = Math.max(3.1, W / 125); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); if (h === null) return; const ink = theme === 'noche' ? '#EAF3F3' : '#0E2127', dim = theme === 'noche' ? '#8FA5AA' : '#5E7177', red = theme === 'noche' ? '#FF6B7F' : '#D21F3C';
  const a0 = Math.ceil((h - X / k) / 5) * 5; c.lineCap = 'butt'; for (let a = a0; a <= h + X / k; a += 5) { const x = X + (a - h) * k, d = ((a % 360) + 360) % 360, big = d % 15 === 0; c.fillStyle = d === 0 ? red : big ? ink : dim; const L = d % 45 === 0 ? 12 : big ? 10 : 6; c.fillRect(x - (big ? 1 : 0.5), H - L, big ? 2 : 1, L); if (big && Math.abs(x - X) > 37 + (CARD[d] ? 9 : 11)) { const t = CARD[d]; text(c, t || String(d), x, H - 21, { size: t ? 15 : 11.5, bold: !!t, color: d === 0 ? red : t ? ink : dim, halo: null }); } }
  if (Number.isFinite(dest)) { let q = ((dest - h + 540) % 360 + 360) % 360 - 180; const e = X - 12, off = Math.abs(q * k) > e, x = X + Math.max(-e, Math.min(e, q * k)); c.beginPath(); if (off) { const s = Math.sign(q); c.moveTo(x + 7 * s, H / 2); c.lineTo(x - 5 * s, H / 2 - 9); c.lineTo(x - 5 * s, H / 2 + 9); } else { c.moveTo(x, H - 13); c.lineTo(x - 7, H - 1); c.lineTo(x + 7, H - 1); } c.closePath(); c.fillStyle = theme === 'noche' ? '#FF7CC4' : '#B5126F'; c.fill(); }
}
export { CARD };
