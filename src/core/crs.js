// Sistemas de coordenadas: lista corta para Colombia, catálogo EPSG completo (carga diferida),
// datum Bogotá por regiones IGAC y lectura/escritura de coordenadas.
import proj4 from './projx.js';

const LL = '+proj=longlat +datum=WGS84 +no_defs';
const TM = (lat, lon) => `+proj=tmerc +lat_0=${lat} +lon_0=${lon} +k=1 +x_0=1000000 +y_0=1000000`;
const GRS = ' +ellps=GRS80 +towgs84=0,0,0 +units=m +no_defs';
const INT = ' +ellps=intl +towgs84=307,304,-318 +units=m +no_defs';

// [código, nombre corto, nombre completo, tipo g/p, definición]
const CORE = [
  [9377, 'Origen Nacional (CTM12)', 'MAGNA-SIRGAS / Origen Nacional', 'p', '+proj=tmerc +lat_0=4 +lon_0=-73 +k=0.9992 +x_0=5000000 +y_0=2000000' + GRS],
  [3116, 'Origen Bogotá', 'MAGNA-SIRGAS / Colombia Bogotá', 'p', TM(4.59620041666667, -74.0775079166667) + GRS],
  [3117, 'Origen Este', 'MAGNA-SIRGAS / Colombia Este', 'p', TM(4.59620041666667, -71.0775079166667) + GRS],
  [3115, 'Origen Oeste', 'MAGNA-SIRGAS / Colombia Oeste', 'p', TM(4.59620041666667, -77.0775079166667) + GRS],
  [3118, 'Origen Este-Este', 'MAGNA-SIRGAS / Colombia Este-Este', 'p', TM(4.59620041666667, -68.0775079166667) + GRS],
  [3114, 'Origen Oeste-Oeste', 'MAGNA-SIRGAS / Colombia Oeste-Oeste', 'p', TM(4.59620041666667, -80.0775079166667) + GRS],
  [4326, 'WGS 84 (lat, lon)', 'WGS 84 geográficas', 'g', LL],
  [4686, 'MAGNA-SIRGAS (lat, lon)', 'MAGNA-SIRGAS geográficas', 'g', '+proj=longlat +ellps=GRS80 +towgs84=0,0,0 +no_defs'],
  [32618, 'UTM 18N', 'WGS 84 / UTM zona 18N', 'p', '+proj=utm +zone=18 +datum=WGS84 +units=m +no_defs'],
  [32617, 'UTM 17N', 'WGS 84 / UTM zona 17N', 'p', '+proj=utm +zone=17 +datum=WGS84 +units=m +no_defs'],
  [32619, 'UTM 19N', 'WGS 84 / UTM zona 19N', 'p', '+proj=utm +zone=19 +datum=WGS84 +units=m +no_defs'],
  [21897, 'Bogotá 1975, origen Bogotá', 'Datum Bogotá / Colombia Bogotá', 'p', TM(4.59904722222222, -74.0809166666667) + INT],
  [21896, 'Bogotá 1975, origen Oeste', 'Datum Bogotá / Colombia Oeste', 'p', TM(4.59904722222222, -77.0809166666667) + INT],
  [21898, 'Bogotá 1975, origen Este', 'Datum Bogotá / Colombia Este', 'p', TM(4.59904722222222, -71.0809166666667) + INT],
  [21899, 'Bogotá 1975, origen Este-Este', 'Datum Bogotá / Colombia Este-Este', 'p', TM(4.59904722222222, -68.0809166666667) + INT],
  [4218, 'Bogotá 1975 (lat, lon)', 'Datum Bogotá geográficas', 'g', '+proj=longlat +ellps=intl +towgs84=307,304,-318 +no_defs'],
  [3857, 'Web Mercator', 'WGS 84 / Pseudo-Mercator', 'p', '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs'],
];
// Los códigos del datum Bogotá retirados por EPSG equivalen a los vigentes.
const ALIAS = { 21891: 21896, 21892: 21897, 21893: 21898, 21894: 21899, 4623: 4218, 900913: 3857, 102100: 3857, 102113: 3857, 104199: 4326 };

const T = new Map();
for (const [code, short, name, kind, def] of CORE) T.set(code, { code, short, name, kind, def, core: true });
for (let z = 1; z <= 60; z++) for (const s of [0, 1]) {
  const code = (s ? 32700 : 32600) + z;
  if (!T.has(code)) T.set(code, { code, short: `UTM ${z}${s ? 'S' : 'N'}`, name: `WGS 84 / UTM zona ${z}${s ? 'S' : 'N'}`, kind: 'p', def: `+proj=utm +zone=${z}${s ? ' +south' : ''} +datum=WGS84 +units=m +no_defs` });
}

let full = null;
export function addCatalogue(rows) {
  full = rows;
  for (const [code, name, def, box, kind] of rows) {
    const e = T.get(code);
    if (e) { e.box = box; e.epsgName = name; } else T.set(code, { code, short: name, name, kind, def: def + ' +no_defs', box });
  }
}
export const hasCatalogue = () => !!full;
export const CORE_CODES = CORE.map((c) => c[0]);
export function norm(code) { const n = typeof code === 'number' ? code : parseInt(String(code).replace(/\D+/g, ''), 10); return ALIAS[n] || n; }
export function get(code) { return T.get(norm(code)) || null; }
// Sistema propio definido por el usuario o leído del PDF (WKT/proj4).
export function custom(id, name, def, kind) { const e = { code: id, short: name, name, kind, def, custom: true }; T.set(id, e); return e; }
export function entry(code) { return T.get(code) || get(code) || T.get(4326); }
export const isGeo = (code) => entry(code).kind === 'g';
export const shortName = (code) => entry(code).short;
export const longName = (code) => { const e = entry(code); return e.custom ? e.name : `${e.name} (EPSG:${e.code})`; };

// ── Datum Bogotá 1975: parámetros oficiales por región (EPSG 15714-15721, precisión 1 m).
// Convención 'position vector' de proj4 (rotaciones con signo contrario al de 'coordinate frame').
const BOG = {
  1: '-806.413,-263.5,-622.671,-12.4142185637707,2.99084175323096,39.0346863906349,-20.81616',
  2: '100.783,187.382,-47,9.22383004903209,-2.42380329967319,8.30827832824698,-13.56561',
  3: '336.026,348.565,252.978,17.2412894390071,6.30649282215535,-1.56204977191825,-5.771909',
  4: '963.273,486.386,190.997,16.4850360280866,1.66882584284416,-21.6928490465265,-13.89914',
  5: '-90.29,247.559,-21.989,8.69688534851263,4.18803362841004,12.8082668496251,2.181658',
  6: '-0.562,244.299,-456.938,-6.8668709851194,8.25267346177889,9.2967797230575,3.74656',
  7: '-305.356,222.004,-30.023,9.69049385992583,-1.03196819622539,19.7573941768278,6.325747',
  8: '221.899,274.136,-397.554,-2.80844591036278,0.44850858891268,2.81017234679107,-2.199943',
};
export function bogotaRegion(lon, lat) {
  if (lon < -79.2 || lon > -66.8 || lat < -4.3 || lat > 13) return 0;
  const W = lon <= -74.4;
  if (lat >= 9.4) return lon >= -73 ? 1 : 2;
  if (lat >= 5) { if (W) return lat >= 8 ? 3 : 5; if (lon <= -72) return 4; return 8; }
  if (W && lat >= 3) return 6;
  if (lat < 3 && lon <= -74) return 7;
  return 8;
}
const isBog = (def) => typeof def === 'string' && def.includes('+towgs84=307,304,-318');
const conv = new Map();
function converter(def) { let c = conv.get(def); if (!c) { c = proj4(LL, def); conv.set(def, c); } return c; }
const regional = (def, r) => (r ? def.replace('307,304,-318', BOG[r]) : def);

export function defFromLL(def, lon, lat) { return converter(isBog(def) ? regional(def, bogotaRegion(lon, lat)) : def).forward([lon, lat]); }
export function defToLL(def, x, y) {
  let p = converter(def).inverse([x, y]);
  if (isBog(def)) { const r = bogotaRegion(p[0], p[1]); if (r) p = converter(regional(def, r)).inverse([x, y]); }
  return p;
}
export const fromLL = (code, lon, lat) => (code === 4326 ? [lon, lat] : defFromLL(entry(code).def, lon, lat));
export const toLL = (code, x, y) => (code === 4326 ? [x, y] : defToLL(entry(code).def, x, y));

export const utmFor = (lon, lat) => (lat >= 0 ? 32600 : 32700) + Math.max(1, Math.min(60, Math.floor((lon + 180) / 6) + 1));
export function colombiaZone(lon) { return lon < -78.5775 ? 3114 : lon < -75.5775 ? 3115 : lon < -72.5775 ? 3116 : lon < -69.5775 ? 3117 : 3118; }
export const inColombia = (lon, lat) => lon > -84.8 && lon < -66.8 && lat > -4.3 && lat < 15.6;

// Azimut de cuadrícula = azimut verdadero + este valor.
export function gridOffset(code, lon, lat) {
  if (isGeo(code)) return 0;
  const a = fromLL(code, lon, lat), b = fromLL(code, lon, lat + 1e-4);
  return Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI;
}

// ── Búsqueda
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function search(q, lon, lat, max = 60) {
  const w = plain(q).split(/[\s/,()]+/).filter(Boolean);
  if (!w.length) return [];
  const out = [];
  for (const e of T.values()) {
    if (e.custom) continue;
    const hay = plain(`${e.code} epsg:${e.code} ${e.short} ${e.name} ${e.epsgName || ''}`);
    if (!w.every((x) => hay.includes(x))) continue;
    let s = e.core ? 0 : 5;
    if (String(e.code) === w[0]) s -= 20;
    if (lon !== undefined && e.box) { const [a, b, c, d] = e.box; if (!(lon >= a && lon <= c && lat >= b && lat <= d)) s += 10; }
    out.push([s, e]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, max).map((x) => x[1]);
}

// ── Formato
const nf = (d) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: true });
const NF = [0, 1, 2, 3].map(nf);
export const num = (v, d = 0) => (Number.isFinite(v) ? (NF[d] || nf(d)).format(v) : '—');
export function dms(v, pos, neg, dec = 1) {
  const s = v < 0 ? neg : pos; let t = Math.round(Math.abs(v) * 3600 * 10 ** dec) / 10 ** dec;
  const d = Math.floor(t / 3600); t -= d * 3600; const m = Math.floor(t / 60); t -= m * 60;
  return `${d}°${String(m).padStart(2, '0')}'${t.toFixed(dec).padStart(dec ? 3 + dec : 2, '0')}"${s}`;
}
// Devuelve las dos coordenadas ya rotuladas, en el orden en que se leen (N/E o lat/lon).
export function format(code, lon, lat, { dec = 1, geo = 'dec' } = {}) {
  const [x, y] = fromLL(code, lon, lat);
  if (isGeo(code)) {
    if (geo === 'dms') return { la: 'Lat', a: dms(y, 'N', 'S'), lb: 'Lon', b: dms(x, 'E', 'O'), copy: `${dms(y, 'N', 'S', 2)} ${dms(x, 'E', 'W', 2)}`, x, y };
    return { la: 'Lat', a: y.toFixed(6).replace('.', ','), lb: 'Lon', b: x.toFixed(6).replace('.', ','), copy: `${y.toFixed(7)}, ${x.toFixed(7)}`, x, y };
  }
  return { la: 'N', a: num(y, dec), lb: 'E', b: num(x, dec), copy: `E ${x.toFixed(2)} N ${y.toFixed(2)}`, x, y };
}

// ── Lectura de lo que escribe una persona
export function parseNumber(s) {
  s = String(s).trim().replace(/[\s\u00a0\u202f']/g, '').replace(/m$/i, '');
  if (!/^[+-]?[\d.,]+$/.test(s) || !/\d/.test(s)) return NaN;
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
  if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c >= 0) s = (s.match(/,/g).length > 1 || (/^[+-]?\d{1,3},\d{3}$/.test(s) && Math.abs(parseInt(s, 10)) > 180)) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (p >= 0 && s.match(/\./g).length > 1) s = s.replace(/\./g, '');
  const v = Number(s);
  return Number.isFinite(v) ? v : NaN;
}
// Grados decimales, grados-minutos o grados-minutos-segundos, con letra o signo. O = oeste.
export function parseAngle(s) {
  let t = String(s).trim().toUpperCase().replace(/[º˚]/g, '°').replace(/[′’‘´`]/g, "'").replace(/[″”“]|''/g, '"');
  let sign = 1, axis = null;
  const m = t.match(/[NSEWO]/g);
  if (m) { const k = m[m.length - 1]; if (k === 'S' || k === 'W' || k === 'O') sign = -1; axis = k === 'N' || k === 'S' ? 'lat' : 'lon'; t = t.replace(/[A-Z]/g, ' ').trim(); }
  if (/^-/.test(t)) { sign = -1; }
  t = t.replace(/^[+-]\s*/, '');
  const parts = t.split(/[°'"\s:]+/).filter(Boolean).map((q) => Number(q.replace(',', '.')));
  if (!parts.length || parts.length > 3 || parts.some((q) => !Number.isFinite(q) || q < 0)) return { v: NaN, axis };
  if (parts.length > 1 && (parts[1] >= 60 || (parts[2] ?? 0) >= 60)) return { v: NaN, axis };
  return { v: sign * (parts[0] + (parts[1] || 0) / 60 + (parts[2] || 0) / 3600), axis };
}
// Dos casillas (a = norte o latitud, b = este o longitud) → {lon, lat}
export function parseFields(code, a, b) {
  if (isGeo(code)) {
    let p = parseAngle(a), q = parseAngle(b);
    if (p.axis === 'lon' || q.axis === 'lat') [p, q] = [q, p];
    if (!Number.isFinite(p.v) || !Number.isFinite(q.v) || Math.abs(p.v) > 90 || Math.abs(q.v) > 180) return null;
    const [lon, lat] = toLL(code, q.v, p.v); return { lon, lat };
  }
  const n = parseNumber(a), e = parseNumber(b);
  if (!Number.isFinite(n) || !Number.isFinite(e)) return null;
  const [lon, lat] = toLL(code, e, n);
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90) return null;
  return { lon, lat };
}
// Texto pegado con las dos coordenadas juntas (WhatsApp, Google Maps, una tabla) → {a, b, geo}
export function splitPair(text, code) {
  let t = String(text).replace(/\u00a0|\u202f/g, ' ').trim();
  const url = t.match(/(?:@|[?&](?:q|ll|query|destination)=|geo:)(-?\d+\.\d+)\s*(?:,|%2C)\s*(-?\d+\.\d+)/i);
  if (url) return { a: url[1], b: url[2], geo: true };
  let m = t.match(/^(?:lat(?:itud)?\.?\s*[:=]?\s*)?([^,;NSEWO]*[NS])[\s,;]+(?:lon(?:gitud)?\.?\s*[:=]?\s*)?([^,;NS]*[EWO])$/i);
  if (m && /\d/.test(m[1]) && /\d/.test(m[2])) return { a: m[1].trim(), b: m[2].trim(), geo: true };
  const lab = {}; const re = /(?:^|[\s,;(])(N(?:orte|orth(?:ing)?)?|Y|E(?:ste|ast(?:ing)?)?|X|Lat(?:itud)?|Lon(?:g(?:itud)?)?)\s*[:=.]?\s*([+-]?\d[\d.,' ]*\d|\d)/gi;
  while ((m = re.exec(t))) { const k = m[1][0].toUpperCase(); const v = m[2].replace(/[\s,;.]+$/, ''); if (/^lat/i.test(m[1])) { lab.a = v; lab.geo = true; } else if (/^lon/i.test(m[1])) { lab.b = v; lab.geo = true; } else if (k === 'N' || k === 'Y') lab.a = v; else lab.b = v; }
  if (lab.a && lab.b) return { a: lab.a, b: lab.b, geo: !!lab.geo };
  let p = t.split(/[;\t\n]+|,\s+|\s{2,}/).map((s) => s.trim()).filter(Boolean);
  if (p.length !== 2) p = t.split(/\s+/).filter(Boolean);
  if (p.length !== 2 && /^-?\d+\.\d+,-?\d+\.\d+$/.test(t)) p = t.split(',');
  if (p.length !== 2) return null;
  const u = parseNumber(p[0].replace(/,$/, '')), v = parseNumber(p[1]);
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  const geo = Math.abs(u) <= 90 && Math.abs(v) <= 180;
  if (geo) return { a: p[0].replace(/,$/, ''), b: p[1], geo };
  // Planas sin rótulo: se prueba E,N y N,E y se escoge la que cae cerca de Colombia.
  if (code !== undefined && !isGeo(code)) {
    try { const w = toLL(code, u, v); const z = toLL(code, v, u); if (!inColombia(...w) && inColombia(...z)) return { a: p[0], b: p[1], geo }; } catch { /* sigue */ }
  }
  return { a: p[1], b: p[0].replace(/,$/, ''), geo };
}
export { proj4, LL };
