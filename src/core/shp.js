// Shapefile: escritura (puntos, líneas, polígonos) y lectura. Se entrega en .zip con .shp .shx .dbf .prj .cpg
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';

const enc = (s) => strToU8(String(s ?? ''));
function clip(s, n) { let u = enc(s); if (u.length <= n) return u; let e = n; while (e > 0 && (u[e] & 0xc0) === 0x80) e--; return u.subarray(0, e); }

export function dbf(fields, rows) {
  const rl = 1 + fields.reduce((s, f) => s + f.n, 0), hl = 32 + 32 * fields.length + 1, b = new Uint8Array(hl + rl * rows.length + 1), v = new DataView(b.buffer), now = new Date();
  b[0] = 3; b[1] = now.getFullYear() - 1900; b[2] = now.getMonth() + 1; b[3] = now.getDate(); v.setUint32(4, rows.length, true); v.setUint16(8, hl, true); v.setUint16(10, rl, true);
  fields.forEach((f, i) => { const o = 32 + 32 * i; b.set(enc(f.k).subarray(0, 10), o); b[o + 11] = f.t.charCodeAt(0); b[o + 16] = f.n; b[o + 17] = f.d || 0; });
  b[hl - 1] = 13; let o = hl;
  for (const r of rows) {
    b.fill(32, o, o + rl); let p = o + 1;
    for (const f of fields) { const x = r[f.k]; if (f.t === 'N') { const s = Number.isFinite(x) ? Number(x).toFixed(f.d || 0) : ''; if (s.length <= f.n) b.set(enc(s), p + f.n - s.length); } else b.set(clip(x, f.n), p); p += f.n; }
    o += rl;
  }
  b[o] = 26; return b;
}
// kind: 'point' | 'line' | 'polygon'. Cada fila: {geom, attrs}; geom = [x,y] o [[[x,y]…]…] (partes)
export function shp(kind, rows) {
  const type = { point: 1, line: 3, polygon: 5 }[kind], recs = []; let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
  for (const { geom } of rows) {
    if (kind === 'point') { const b = new ArrayBuffer(20), v = new DataView(b); v.setInt32(0, 1, true); v.setFloat64(4, geom[0], true); v.setFloat64(12, geom[1], true); recs.push(new Uint8Array(b)); X0 = Math.min(X0, geom[0]); X1 = Math.max(X1, geom[0]); Y0 = Math.min(Y0, geom[1]); Y1 = Math.max(Y1, geom[1]); continue; }
    const parts = kind === 'polygon' ? geom.map((p, i) => { p = p.slice(); const a = p[0], z = p.at(-1); if (a[0] !== z[0] || a[1] !== z[1]) p.push(a); let s = 0; for (let j = 1; j < p.length; j++) s += (p[j][0] - p[j - 1][0]) * (p[j][1] + p[j - 1][1]); if ((s < 0) === (i === 0)) p.reverse(); return p; }) : geom;
    const n = parts.reduce((s, p) => s + p.length, 0), b = new ArrayBuffer(44 + 4 * parts.length + 16 * n), v = new DataView(b); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    v.setInt32(0, type, true); v.setInt32(36, parts.length, true); v.setInt32(40, n, true); let q = 0, o = 44 + 4 * parts.length;
    parts.forEach((p, i) => { v.setInt32(44 + 4 * i, q, true); q += p.length; for (const [x, y] of p) { v.setFloat64(o, x, true); v.setFloat64(o + 8, y, true); o += 16; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
    [x0, y0, x1, y1].forEach((z, i) => v.setFloat64(4 + 8 * i, z, true)); recs.push(new Uint8Array(b)); X0 = Math.min(X0, x0); X1 = Math.max(X1, x1); Y0 = Math.min(Y0, y0); Y1 = Math.max(Y1, y1);
  }
  const len = 100 + recs.reduce((s, r) => s + 8 + r.length, 0), A = new Uint8Array(len), B = new Uint8Array(100 + 8 * recs.length);
  for (const [u, l] of [[A, len], [B, B.length]]) { const v = new DataView(u.buffer); v.setInt32(0, 9994); v.setInt32(24, l / 2); v.setInt32(28, 1000, true); v.setInt32(32, type, true); [X0, Y0, X1, Y1].forEach((z, i) => v.setFloat64(36 + 8 * i, Number.isFinite(z) ? z : 0, true)); }
  const a = new DataView(A.buffer), b = new DataView(B.buffer); let o = 100;
  recs.forEach((r, i) => { b.setInt32(100 + 8 * i, o / 2); b.setInt32(104 + 8 * i, r.length / 2); a.setInt32(o, i + 1); a.setInt32(o + 4, r.length / 2); A.set(r, o + 8); o += 8 + r.length; });
  return { shp: A, shx: B };
}
export function shpZip(sets, prj) {
  const f = {};
  for (const { name, kind, fields, rows } of sets) { if (!rows.length) continue; const g = shp(kind, rows); f[name + '.shp'] = g.shp; f[name + '.shx'] = g.shx; f[name + '.dbf'] = dbf(fields, rows.map((r) => r.attrs)); f[name + '.prj'] = enc(prj); f[name + '.cpg'] = enc('UTF-8'); }
  return zipSync(f, { level: 6 });
}

// ── Lectura
export function readDbf(b, cpg = '') {
  const v = new DataView(b.buffer, b.byteOffset, b.length), n = v.getUint32(4, true), hl = v.getUint16(8, true), rl = v.getUint16(10, true), F = []; let o = 32;
  while (o < hl - 1 && b[o] !== 13) { let k = ''; for (let i = 0; i < 11 && b[o + i]; i++) k += String.fromCharCode(b[o + i]); F.push({ k, t: String.fromCharCode(b[o + 11]), n: b[o + 16] }); o += 32; }
  const utf = /utf-?8|65001/i.test(cpg), D1 = new TextDecoder('utf-8', { fatal: true }), D2 = new TextDecoder('windows-1252'); const txt = (u) => { if (!utf && !cpg) { try { return D1.decode(u); } catch { return D2.decode(u); } } return utf ? new TextDecoder().decode(u) : D2.decode(u); };
  const rows = []; for (let i = 0; i < n; i++) { let p = hl + i * rl + 1; const r = {}; for (const f of F) { const s = txt(b.subarray(p, p + f.n)).replace(/\0+$/, '').trim(); r[f.k] = f.t === 'N' || f.t === 'F' ? (s === '' ? null : Number(s)) : s; p += f.n; } rows.push(r); }
  return rows;
}
export function readShp(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length), out = []; let o = 100;
  while (o + 8 <= b.length) {
    const l = v.getInt32(o + 4) * 2, s = o + 8; if (l <= 0) break; const t = v.getInt32(s, true) % 10;
    if (t === 1) out.push({ type: 'Point', c: [v.getFloat64(s + 4, true), v.getFloat64(s + 12, true)] });
    else if (t === 8) { const n = v.getInt32(s + 36, true), c = []; for (let i = 0; i < n; i++) c.push([v.getFloat64(s + 40 + 16 * i, true), v.getFloat64(s + 48 + 16 * i, true)]); out.push({ type: 'MultiPoint', c }); } else if (t === 3 || t === 5) {
      const np = v.getInt32(s + 36, true), n = v.getInt32(s + 40, true), st = []; for (let i = 0; i < np; i++) st.push(v.getInt32(s + 44 + 4 * i, true)); st.push(n); const q = s + 44 + 4 * np, c = [];
      for (let i = 0; i < np; i++) { const p = []; for (let j = st[i]; j < st[i + 1]; j++) p.push([v.getFloat64(q + 16 * j, true), v.getFloat64(q + 16 * j + 8, true)]); c.push(p); }
      out.push({ type: t === 3 ? 'Line' : 'Polygon', c });
    } else out.push(null);
    o = s + l;
  }
  return out;
}
// Zip con uno o varios shapefiles → [{name, prj, feats:[{type, c, attrs}]}]
export function readShpZip(bytes) {
  const f = unzipSync(bytes), out = [];
  for (const k of Object.keys(f)) if (/\.shp$/i.test(k) && !/__MACOSX/.test(k)) {
    const base = k.slice(0, -4), g = (e) => { const q = Object.keys(f).find((z) => z.toLowerCase() === (base + e).toLowerCase()); return q ? f[q] : null; };
    const geo = readShp(f[k]), d = g('.dbf'), cpg = g('.cpg'), at = d ? readDbf(d, cpg ? strFromU8(cpg).trim() : '') : [], p = g('.prj');
    out.push({ name: base.split('/').pop(), prj: p ? strFromU8(p) : '', feats: geo.map((x, i) => x && { ...x, attrs: at[i] || {} }).filter(Boolean) });
  }
  return out;
}
