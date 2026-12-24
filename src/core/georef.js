// Georreferenciación de planos: lee la que trae el PDF (ISO 32000 de ArcMap, ArcGIS Pro, QGIS y GDAL;
// LGIDict de GeoPDF antiguos), ajusta la relación página ↔ terreno y permite georreferenciar a mano.
import { PdfFile, pdfText, Name, isDict } from './pdfobj.js';
import { proj4, get, norm, defFromLL, defToLL, CORE_CODES, inColombia, utmFor } from './crs.js';

const D2R = Math.PI / 180, R2D = 180 / Math.PI;

// ── Ajustes por mínimos cuadrados ──────────────────────────────────────────
// Afín general: E = a·x + b·y + c ; N = d·x + e·y + f
export function fitAffine(pts) {
  const n = pts.length, mx = avg(pts, 0), my = avg(pts, 1), mE = avg(pts, 2), mN = avg(pts, 3);
  let xx = 0, xy = 0, yy = 0, xE = 0, yE = 0, xN = 0, yN = 0;
  for (const p of pts) { const x = p[0] - mx, y = p[1] - my, E = p[2] - mE, N = p[3] - mN; xx += x * x; xy += x * y; yy += y * y; xE += x * E; yE += y * E; xN += x * N; yN += y * N; }
  const det = xx * yy - xy * xy;
  if (n < 3 || Math.abs(det) < 1e-9 * (xx * yy + 1e-30)) return null;
  const a = (xE * yy - yE * xy) / det, b = (yE * xx - xE * xy) / det, d = (xN * yy - yN * xy) / det, e = (yN * xx - xN * xy) / det;
  return [a, b, mE - a * mx - b * my, d, e, mN - d * mx - e * my];
}
// Semejanza (escala única + giro), con el eje Y de la página hacia abajo: E = p·x − q·y + c ; N = −q·x − p·y + f
export function fitSimilarity(pts) {
  const mx = avg(pts, 0), my = avg(pts, 1), mE = avg(pts, 2), mN = avg(pts, 3); let s = 0, p = 0, q = 0;
  for (const t of pts) { const x = t[0] - mx, y = t[1] - my, E = t[2] - mE, N = t[3] - mN; s += x * x + y * y; p += x * E - y * N; q += -y * E - x * N; }
  if (pts.length < 2 || s < 1e-12) return null;
  p /= s; q /= s;
  return [p, -q, mE - p * mx + q * my, -q, -p, mN + q * mx + p * my];
}
const avg = (a, i) => a.reduce((s, p) => s + p[i], 0) / a.length;
export const apply = (A, x, y) => [A[0] * x + A[1] * y + A[2], A[3] * x + A[4] * y + A[5]];
export function invert(A) { const [a, b, c, d, e, f] = A, k = a * e - b * d; return [e / k, -b / k, (b * f - c * e) / k, -d / k, a / k, (c * d - a * f) / k]; }
export const residuals = (A, pts) => pts.map((p) => { const [E, N] = apply(A, p[0], p[1]); return Math.hypot(E - p[2], N - p[3]); });
export const rms = (r) => Math.sqrt(r.reduce((s, v) => s + v * v, 0) / Math.max(1, r.length));

// ── Sistema de coordenadas declarado en el PDF ─────────────────────────────
const DATUM = [
  [/bogot/i, [307, 304, -318]], [/provisional_?s|psad_?(19)?56|psad56/i, [-288, 175, -376]], [/south_?american_?(datum_?)?(19)?69|sad_?(19)?69/i, [-66.87, 4.37, -38.52]],
  [/north_?american_?(datum_?)?(19)?27|nad_?(19)?27/i, [-8, 160, 176]], [/european_?(datum_?)?(19)?50|ed_?(19)?50/i, [-87, -98, -121]], [/la_?canoa/i, [-273.5, 110.6, -357.9]],
  [/wgs_?(19)?72/i, [0, 0, 4.5, 0, 0, 0.554, 0.2263]], [/osgb/i, [446.448, -125.157, 542.06, 0.15, 0.247, 0.842, -20.489]],
];
function paramsOf(def) { const g = (k) => { const m = def.match(new RegExp(`\\+${k}=(\\S+)`)); return m ? m[1] : null; }; return { proj: g('proj'), lat0: +(g('lat_0') || 0), lon0: +(g('lon_0') || 0), k: +(g('k') || g('k_0') || 1), x0: +(g('x_0') || 0), y0: +(g('y_0') || 0), tw: g('towgs84') || '0,0,0', zone: g('zone') }; }
const near = (a, b, t) => Math.abs(a - b) <= t;

export function crsFromWkt(wkt, epsg) {
  if (epsg) { const e = get(epsg); if (e) return { code: e.code, name: e.name, def: e.def, kind: e.kind }; }
  if (!wkt) return null;
  const auth = [...wkt.matchAll(/(?:AUTHORITY\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?|ID\s*\[\s*"EPSG"\s*,\s*(\d+))\s*\]\s*\]\s*$/g)].pop();
  if (auth) { const e = get(auth[1] || auth[2]); if (e) return { code: e.code, name: e.name, def: e.def, kind: e.kind }; }
  const name = (wkt.match(/^\s*\w+\s*\[\s*"([^"]*)"/) || [])[1] || 'Sistema del PDF';
  const datum = (wkt.match(/DATUM\s*\[\s*"([^"]*)"/i) || [])[1] || '';
  let P; try { P = new proj4.Proj(wkt); } catch { return null; }
  const old = DATUM.find(([re]) => re.test(datum) || re.test(name)), bog = old && old[1][0] === 307, geo = P.projName === 'longlat';
  // ¿Es uno de los sistemas conocidos? Se compara por parámetros, no por nombre.
  for (const c of [...CORE_CODES, utmGuess(P)]) {
    const e = c && get(c); if (!e || (e.kind === 'g') !== geo) continue;
    const q = paramsOf(e.def), isB = q.tw.startsWith('307'); if (isB !== !!bog || (old && !bog)) continue;
    if (geo) { if (/wgs_?\s?(19)?84/i.test(datum + name) ? e.code === 4326 : isB ? e.code === 4218 : /magna|sirgas/i.test(datum + name) && e.code === 4686) return out(e); continue; }
    // Mismos parámetros y mismo datum: NAD83 o ETRS89 conservan su propio nombre.
    if (!isB && !(e.code > 32600 && e.code < 32761 || e.code === 3857 ? /wgs_?\s?(19)?84/i : /magna|sirgas/i).test(datum + ' ' + name)) continue;
    if (q.proj === 'merc' || !/merc|utm/i.test(P.projName || '') || /pseudo|sphere/i.test(name)) { if (e.code === 3857 && /web_?mercator|pseudo-?_?mercator/i.test(wkt)) return out(e); continue; }
    const lat0 = q.proj === 'utm' ? 0 : q.lat0, lon0 = q.proj === 'utm' ? +q.zone * 6 - 183 : q.lon0, k = q.proj === 'utm' ? 0.9996 : q.k, x0 = q.proj === 'utm' ? 5e5 : q.x0, y0 = q.proj === 'utm' ? (/south/.test(e.def) ? 1e7 : 0) : q.y0;
    if (near((P.lat0 || 0) * R2D, lat0, 2e-6) && near((P.long0 || 0) * R2D, lon0, 2e-6) && near(P.k0 || 1, k, 1e-7) && near(P.x0 || 0, x0, 0.01) && near(P.y0 || 0, y0, 0.01) && near(P.to_meter || 1, 1, 1e-9)) return out(e);
  }
  const pretty = name.replace(/_/g, ' ');
  if (bog && /tmerc|transverse|gauss|utm/i.test(P.projName || '')) return { code: null, name: pretty, kind: 'p', def: `+proj=tmerc +lat_0=${P.lat0 * R2D} +lon_0=${P.long0 * R2D} +k=${P.k0 || 1} +x_0=${P.x0 || 0} +y_0=${P.y0 || 0} +ellps=intl +towgs84=307,304,-318 +units=m +no_defs` };
  return { code: null, name: pretty, kind: geo ? 'g' : 'p', wkt, tw: old ? old[1] : null };
  function out(e) { return { code: e.code, name: e.name, def: e.def, kind: e.kind }; }
}
const utmGuess = (P) => (P.long0 !== undefined && near(P.k0 || 1, 0.9996, 1e-7) && near(P.x0 || 0, 5e5, 0.01) ? (P.y0 > 1 ? 32700 : 32600) + Math.round((P.long0 * R2D + 183) / 6) : null);

let seq = 0; const reg = new Map();
// Devuelve la definición que entiende proj4; un WKT se registra con sus parámetros de datum.
export function defOf(crs) {
  if (crs.def) return crs.def;
  if (!crs.wkt) return '+proj=longlat +datum=WGS84 +no_defs';
  if (!reg.has(crs.wkt)) { const id = 'GEOPDF:' + ++seq; proj4.defs(id, crs.wkt); const d = proj4.defs(id); if (crs.tw) { d.datum_params = crs.tw.slice(); d.datumCode = 'none'; } else if (!d.datum_params) d.datum_params = [0, 0, 0]; reg.set(crs.wkt, id); }
  return reg.get(crs.wkt);
}
// lat/lon del mismo datum del plano → coordenadas del plano (sin cambio de datum).
function sameDatum(def) {
  const P = new proj4.Proj(def);
  if (P.projName === 'longlat') return (lon, lat) => [lon, lat];
  return (lon, lat) => { const p = P.forward({ x: lon * D2R - (P.from_greenwich || 0), y: lat * D2R }), u = P.to_meter || 1; return [p.x / u, p.y / u]; };
}

// ── Marco de datos ─────────────────────────────────────────────────────────
export class Frame {
  constructor(j) { Object.assign(this, j); this.def = defOf(j.crs); this.inv = invert(j.A); this.geo = j.crs.kind === 'g'; }
  json() { const { name, crs, A, poly, scale, err, src, gcps } = this; return { name, crs, A, poly, scale, err, src, gcps }; }
  page(lon, lat) { try { const p = defFromLL(this.def, lon, lat); return Number.isFinite(p[0]) ? apply(this.inv, p[0], p[1]) : null; } catch { return null; } }
  ll(x, y) { try { const p = apply(this.A, x, y), q = defToLL(this.def, p[0], p[1]); return Number.isFinite(q[0]) && Number.isFinite(q[1]) && Math.abs(q[1]) <= 90 ? q : null; } catch { return null; } }
  // Dirección del norte verdadero en la página (grados, horario desde «arriba»).
  north(x, y) { const g = this.ll(x, y); if (!g) return 0; const a = this.page(g[0], g[1]), b = this.page(g[0], g[1] + 5e-4); return a && b ? Math.atan2(b[0] - a[0], a[1] - b[1]) * R2D : 0; }
  // Metros en el terreno por unidad de página.
  mpu(x, y) { const g = this.ll(x, y), k = 1e-4; if (!g) return 1; const a = this.page(g[0], g[1]), b = this.page(g[0], g[1] + k); return a && b ? k * 110574.3 * (1 + 0.00994 * Math.sin(g[1] * D2R) ** 2) / Math.hypot(b[0] - a[0], b[1] - a[1]) : 1; }
  inside(x, y) { return !this.poly || inPoly(this.poly, x, y); }
  center() { const p = this.poly; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [(x0 + x1) / 2, (y0 + y1) / 2, x0, y0, x1, y1]; }
}
export function inPoly(poly, x, y) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
const area = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(s / 2); };

// Ajusta un marco desde puntos [x página, y página, E, N] en el sistema `crs`.
export function solve(pts, crs, { name = '', poly = null, src = 'pdf', unit = 1, free = false } = {}) {
  const S = fitSimilarity(pts), A = pts.length >= 3 ? fitAffine(pts) : null;
  if (!S && !A) return null;
  const rs = S ? rms(residuals(S, pts)) : Infinity, ra = A ? rms(residuals(A, pts)) : Infinity;
  const mPt = S ? Math.hypot(S[0], S[1]) : Math.sqrt(Math.abs(A[0] * A[4] - A[1] * A[3])); // unidades del terreno por punto
  const k = crs.kind === 'g' ? 1 / 111320 : 1;
  // El plano se dibuja con una sola escala: se prefiere la semejanza salvo que el afín sea claramente mejor.
  const use = !A || (S && crs.kind !== 'g' && rs <= Math.max(ra * 1.6 + 0.02 * mPt, 0.8 * k, 0.25 * mPt)) ? S : A;
  const err = use === S ? rs : ra;
  const f = new Frame({ name, crs, A: use, poly, src, err: err / k });
  const c = poly ? f.center() : [avg(pts, 0), avg(pts, 1)];
  f.scale = f.mpu(c[0], c[1]) / (0.0254 / 72) / unit;
  if (free) f.residual = residuals(use, pts).map((r) => r / k);
  return f;
}

// ── Lectura del PDF ────────────────────────────────────────────────────────
// Transformación de espacio de usuario a página visible (y hacia abajo), igual a la de pdf.js a escala 1.
export function pageBox(pg, file) {
  const nums = (b) => { b = file.get(b); return Array.isArray(b) && b.length === 4 ? b.map((v) => +file.get(v)) : null; };
  const nm = (b) => b && [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
  const media = nm(nums(pg.MediaBox)) || [0, 0, 612, 792], crop = nm(nums(pg.CropBox)) || media;
  let v = [Math.max(media[0], crop[0]), Math.max(media[1], crop[1]), Math.min(media[2], crop[2]), Math.min(media[3], crop[3])];
  if (!(v[2] - v[0] > 0 && v[3] - v[1] > 0)) v = media;
  const rot = ((Math.round((file.get(pg.Rotate) || 0) / 90) * 90) % 360 + 360) % 360, u = file.get(pg.dict.UserUnit) || 1;
  const w = v[2] - v[0], h = v[3] - v[1];
  const to = (x, y) => { x -= v[0]; y -= v[1]; const p = rot === 0 ? [x, h - y] : rot === 90 ? [y, x] : rot === 180 ? [w - x, y] : [h - y, w - x]; return [p[0] * u, p[1] * u]; };
  return { to, unit: u, rot, view: v, w: (rot % 180 ? h : w) * u, h: (rot % 180 ? w : h) * u };
}

export function readPage(file, pg) {
  const box = pageBox(pg, file), frames = [], notes = [];
  const g = (v) => file.get(v), arr = (v) => { v = g(v); return Array.isArray(v) ? v.map((q) => { q = g(q); return typeof q === 'string' ? parseFloat(q) : q; }) : null; };
  const add = (vp) => {
    vp = g(vp); if (!isDict(vp)) return;
    const m = g(vp.Measure); if (!isDict(m) || g(m.Subtype)?.name !== 'GEO') return;
    const b = arr(vp.BBox) || box.view, gp = arr(m.GPTS); let lp = arr(m.LPTS);
    if (!gp || gp.length < 6) return;
    if (!lp || lp.length < gp.length) lp = [0, 0, 0, 1, 1, 1, 1, 0].slice(0, gp.length);
    const gcs = g(m.GCS), wkt = isDict(gcs) ? pdfText(g(gcs.WKT)) : '', epsg = isDict(gcs) ? g(gcs.EPSG) : null;
    let crs = null; try { crs = crsFromWkt(/^[\x20-\x7e\s\u00a0-\u00ff]*$/.test(wkt) ? wkt : '', Number.isInteger(epsg) ? epsg : null); } catch { /* se deduce abajo */ }
    if (!crs) { const la = gp[0], lo = gp[1]; const e = get(inColombia(lo, la) ? 9377 : utmFor(lo, la)); crs = { code: e.code, name: e.name, def: e.def, kind: 'p', guessed: true }; notes.push('El PDF no declara su sistema de coordenadas; se dedujo por la posición.'); }
    const fw = sameDatum(defOf(crs));
    // El BBox se usa en el orden en que viene escrito (ArcMap lo escribe con la Y invertida). Un plano nunca está en espejo.
    const build = (flip) => { const U = (l, q) => { const s = flip ? 1 - q : q; return box.to(b[0] + (b[2] - b[0]) * l, b[1] + (b[3] - b[1]) * s); }; const pts = []; for (let i = 0; i + 1 < gp.length; i += 2) { const [x, y] = U(lp[i], lp[i + 1]), [E, N] = fw(gp[i + 1], gp[i]); if (Number.isFinite(E)) pts.push([x, y, E, N]); } return { pts, U }; };
    let { pts, U } = build(false); const T = fitAffine(pts); if (!T) return;
    if (T[0] * T[4] - T[1] * T[3] > 0) ({ pts, U } = build(true));
    const bd = arr(m.Bounds); let poly = [];
    if (bd && bd.length >= 6) for (let i = 0; i + 1 < bd.length; i += 2) poly.push(U(bd[i], bd[i + 1]));
    if (poly.length > 3 && near(poly[0][0], poly.at(-1)[0], 1e-6) && near(poly[0][1], poly.at(-1)[1], 1e-6)) poly.pop();
    if (poly.length < 3 || area(poly) < 1) poly = [[0, 0], [0, 1], [1, 1], [1, 0]].map((q) => U(...q));
    const f = solve(pts, crs, { name: pdfText(g(vp.Name)).trim(), poly, unit: 1 });
    if (f && Number.isFinite(f.scale) && f.scale > 0) frames.push(f);
  };
  const vp = g(pg.dict.VP); if (Array.isArray(vp)) vp.forEach(add); else if (vp) add(vp);
  if (!frames.length && pg.dict.Measure) add({ Measure: pg.dict.Measure, BBox: box.view });
  if (!frames.length && pg.dict.LGIDict) { const l = g(pg.dict.LGIDict); (Array.isArray(l) ? l : [l]).forEach((d) => { try { const f = lgi(file, g(d), box, arr); if (f) frames.push(f); } catch { /* no soportado */ } }); }
  frames.sort((a, b) => area(b.poly) - area(a.poly));
  return { w: box.w, h: box.h, unit: box.unit, frames, notes };
}

// GeoPDF antiguo (OGC Best Practice 08-139, TerraGo).
function lgi(file, d, box, arr) {
  if (!isDict(d)) return null;
  const g = (v) => file.get(v), s = (v) => { v = g(v); return v instanceof Name ? v.name : typeof v === 'string' ? pdfText(v) : v; }, n = (v) => { v = g(v); return typeof v === 'string' ? parseFloat(v) : v; };
  const pj = g(d.Projection); if (!isDict(pj)) return null;
  const type = String(s(pj.ProjectionType) || '').toUpperCase(), dt = g(pj.Datum);
  let el = '+datum=WGS84';
  if (isDict(dt)) { const e = g(dt.Ellipsoid), t = g(dt.ToWGS84); const a = isDict(e) ? n(e.SemiMajorAxis) : 0, rf = isDict(e) ? n(e.InvFlattening) : 0; if (a && rf) el = `+a=${a} +rf=${rf}`; if (isDict(t)) el += ` +towgs84=${['dx', 'dy', 'dz', 'rx', 'ry', 'rz', 'sf'].map((k) => n(t[k]) || 0).join(',')}`; else el += ' +towgs84=0,0,0'; }
  else { const c = String(s(pj.Datum) || 'WGE').toUpperCase(); if (/^BOO/.test(c)) el = '+ellps=intl +towgs84=307,304,-318'; else if (/^PRP/.test(c)) el = '+ellps=intl +towgs84=-288,175,-376'; else if (/^SAN/.test(c)) el = '+ellps=aust_SA +towgs84=-57,1,-41'; else if (/^NAS/.test(c)) el = '+ellps=clrk66 +towgs84=-8,160,176'; else if (/^NAR/.test(c)) el = '+ellps=GRS80 +towgs84=0,0,0'; else if (/^WD/.test(c)) el = '+ellps=WGS72 +towgs84=0,0,4.5,0,0,0.554,0.2263'; }
  const o = ` +lon_0=${n(pj.CentralMeridian) || 0} +x_0=${n(pj.FalseEasting) || 0} +y_0=${n(pj.FalseNorthing) || 0}`, lat = ` +lat_0=${n(pj.OriginLatitude) || 0}`, k = ` +k=${n(pj.ScaleFactor) || 1}`, sp = ` +lat_1=${n(pj.StandardParallelOne) || 0} +lat_2=${n(pj.StandardParallelTwo) || 0}`;
  const u = /FT|FOOT/i.test(s(pj.Units) || '') ? ' +units=us-ft' : ' +units=m';
  const def = { GEOGRAPHIC: `+proj=longlat ${el}`, GEODETIC: `+proj=longlat ${el}`, UT: `+proj=utm +zone=${n(pj.Zone)}${/S/i.test(s(pj.Hemisphere) || '') ? ' +south' : ''} ${el}${u}`, TC: `+proj=tmerc${lat}${k}${o} ${el}${u}`, MC: `+proj=merc${k}${o} ${el}${u}`, LE: `+proj=lcc${lat}${sp}${o} ${el}${u}`, AC: `+proj=aea${lat}${sp}${o} ${el}${u}`, PG: `+proj=sterea${lat}${k}${o} ${el}${u}` }[type];
  if (!def) return null;
  const geo = /^GEO/.test(type), crs = { code: null, name: s(d.Description) || s(pj.Description) || type, kind: geo ? 'g' : 'p', def: def + ' +no_defs' };
  if (type === 'UT' && el === '+datum=WGS84') { const e = get((/S/i.test(s(pj.Hemisphere) || '') ? 32700 : 32600) + n(pj.Zone)); if (e) Object.assign(crs, { code: e.code, name: e.name, def: e.def }); }
  const ctm = arr(d.CTM); let pts = []; const nl = arr(d.Neatline); let poly = [];
  const v = box.view, cs = [[v[0], v[1]], [v[0], v[3]], [v[2], v[3]], [v[2], v[1]]];
  if (nl && nl.length >= 6) { for (let i = 0; i + 1 < nl.length; i += 2) poly.push(box.to(nl[i], nl[i + 1])); }
  if (ctm && ctm.length === 6) pts = cs.map(([x, y]) => [...box.to(x, y), ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]]);
  else { const r = g(d.Registration); if (!Array.isArray(r)) return null; pts = r.map((q) => arr(q)).filter((q) => q && q.length >= 4).map((q) => [...box.to(q[0], q[1]), q[2], q[3]]); }
  if (poly.length < 3 || area(poly) < 1) poly = cs.map((c) => box.to(...c));
  return solve(pts, crs, { name: crs.name, poly });
}

export function readPdf(bytes, password = '') {
  const file = new PdfFile(bytes, password), pages = file.pages();
  if (!pages.length) throw new Error('El PDF no tiene páginas legibles');
  return { encrypted: file.encrypted, locked: file.locked, pages: pages.map((p) => { try { return readPage(file, p); } catch (e) { const b = pageBox(p, file); return { w: b.w, h: b.h, unit: b.unit, frames: [], notes: ['No se pudo leer la georreferenciación de esta página.'] }; } }) };
}

// ── Georreferenciación manual y archivos de mundo ──────────────────────────
export function solveManual(gcps, crs, w, h) {
  const f = solve(gcps.map((g) => [g.x, g.y, g.E, g.N]), crs, { name: 'Georreferenciado a mano', src: 'manual', poly: [[0, 0], [w, 0], [w, h], [0, h]], free: true });
  if (f) f.gcps = gcps; return f;
}
export function fromWorldFile(text, crs, w, h) {
  const v = text.trim().split(/\s+/).map((s) => parseFloat(s.replace(',', '.'))); if (v.length < 6 || v.slice(0, 6).some((q) => !Number.isFinite(q))) return null;
  const [A, D, B, E, C, F] = v; const p = (x, y) => [x, y, A * (x - 0.5) + B * (y - 0.5) + C, D * (x - 0.5) + E * (y - 0.5) + F];
  return solve([p(0, 0), p(w, 0), p(w, h), p(0, h)], crs, { name: 'Archivo de mundo', src: 'world', poly: [[0, 0], [w, 0], [w, h], [0, h]] });
}
export { norm };
