// Lectura de capas: KML, KMZ, GPX, GeoJSON, SHP (.zip) y CSV. Todo queda en longitud/latitud WGS 84.
import { unzipSync, strFromU8 } from 'fflate';
import { readShpZip } from '../core/shp.js';
import { crsFromWkt, defOf } from '../core/georef.js';
import * as C from '../core/crs.js';
export const ACCEPT = '.kml,.kmz,.gpx,.geojson,.json,.zip,.csv,.txt,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,application/gpx+xml,application/geo+json,application/zip,text/csv';

const xml = (t) => { const d = new DOMParser().parseFromString(t.replace(/^\ufeff/, ''), 'text/xml'); if (d.querySelector('parsererror')) throw new Error('El archivo está dañado o incompleto'); return d; };
const tag = (e, n) => [...e.getElementsByTagNameNS('*', n)], one = (e, n) => tag(e, n)[0]?.textContent?.trim() || '';
const coords = (s) => s.trim().split(/\s+/).map((q) => q.split(',').map(Number)).filter((q) => q.length > 1 && Number.isFinite(q[0]) && Number.isFinite(q[1]));
const strip = (s) => { const d = new DOMParser().parseFromString(s, 'text/html'); d.querySelectorAll('style,script').forEach((q) => q.remove()); return d.body.textContent.replace(/\s+/g, ' ').trim().slice(0, 800); };

export function kml(t) {
  const out = []; for (const p of tag(xml(t), 'Placemark')) {
    const name = [...p.children].find((c) => c.localName === 'name')?.textContent.trim() || '', attrs = {}; const ds = [...p.children].find((c) => c.localName === 'description')?.textContent; if (ds) attrs['Descripción'] = strip(ds); for (const d of tag(p, 'Data')) attrs[d.getAttribute('name')] = one(d, 'value'); for (const d of tag(p, 'SimpleData')) attrs[d.getAttribute('name')] = d.textContent.trim();
    for (const g of tag(p, 'Point')) { const c = coords(one(g, 'coordinates'))[0]; if (c) out.push({ type: 'Point', c, name, attrs }); } for (const g of tag(p, 'LineString')) { const c = coords(one(g, 'coordinates')); if (c.length > 1) out.push({ type: 'Line', c: [c], name, attrs }); }
    for (const g of tag(p, 'Polygon')) { const c = tag(g, 'LinearRing').map((r) => coords(one(r, 'coordinates'))).filter((r) => r.length > 2); if (c.length) out.push({ type: 'Polygon', c, name, attrs }); } for (const g of tag(p, 'Track')) { const c = tag(g, 'coord').map((q) => q.textContent.trim().split(/\s+/).map(Number)); if (c.length > 1) out.push({ type: 'Line', c: [c], name, attrs }); }
  } return out;
}
export function gpx(t) {
  const d = xml(t), out = [], pt = (e) => [Number(e.getAttribute('lon')), Number(e.getAttribute('lat')), Number(one(e, 'ele')) || 0], nm = (e) => [...e.children].find((c) => c.localName === 'name')?.textContent.trim() || '';
  for (const w of tag(d, 'wpt')) out.push({ type: 'Point', c: pt(w), name: nm(w), attrs: { 'Descripción': one(w, 'desc') || one(w, 'cmt'), Fecha: one(w, 'time') } }); for (const r of tag(d, 'trk')) { const c = tag(r, 'trkseg').map((s) => tag(s, 'trkpt').map(pt)).filter((s) => s.length > 1); if (c.length) out.push({ type: 'Line', c, name: nm(r), attrs: {} }); } for (const r of tag(d, 'rte')) { const c = tag(r, 'rtept').map(pt); if (c.length > 1) out.push({ type: 'Line', c: [c], name: nm(r), attrs: {} }); } return out;
}
const NAME = /^(nombre|name|nom|etiqueta|label|id|codigo|código|expediente|titulo|título)/i;
const nameOf = (a) => { for (const k of ['nombre', 'name']) for (const q in a) if (q.toLowerCase() === k && a[q]) return String(a[q]); for (const q in a) if (NAME.test(q) && a[q] !== null && a[q] !== '') return String(a[q]); return ''; };
export function geojson(t, to = (x, y) => [x, y]) {
  const j = JSON.parse(t), out = [], P = (q) => to(q[0], q[1]), add = (g, a) => { if (!g) return; const name = nameOf(a); if (g.type === 'Point') out.push({ type: 'Point', c: P(g.coordinates), name, attrs: a }); else if (g.type === 'MultiPoint') g.coordinates.forEach((c) => out.push({ type: 'Point', c: P(c), name, attrs: a })); else if (g.type === 'LineString') out.push({ type: 'Line', c: [g.coordinates.map(P)], name, attrs: a }); else if (g.type === 'MultiLineString') out.push({ type: 'Line', c: g.coordinates.map((r) => r.map(P)), name, attrs: a }); else if (g.type === 'Polygon') out.push({ type: 'Polygon', c: g.coordinates.map((r) => r.map(P)), name, attrs: a }); else if (g.type === 'MultiPolygon') g.coordinates.forEach((p) => out.push({ type: 'Polygon', c: p.map((r) => r.map(P)), name, attrs: a })); else if (g.type === 'GeometryCollection') g.geometries.forEach((q) => add(q, a)); };
  if (j.type === 'FeatureCollection') j.features.forEach((f) => add(f.geometry, f.properties || {})); else if (j.type === 'Feature') add(j.geometry, j.properties || {}); else add(j, {}); return { feats: out, crs: j.crs?.properties?.name || '' };
}
const conv = (def) => (x, y) => C.defToLL(def, x, y);
export function csv(t) {
  t = t.replace(/^\ufeff/, '').trim(); const l0 = t.split(/\r?\n/)[0], sep = [';', '\t', ',', '|'].sort((a, b) => l0.split(b).length - l0.split(a).length)[0]; const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i <= t.length; i++) { const ch = t[i]; if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else if (ch === undefined) q = false; else c += ch; } else if (ch === '"' && c === '') q = true; else if (ch === sep) { r.push(c); c = ''; } else if (ch === '\n' || ch === undefined) { r.push(c.replace(/\r$/, '')); if (r.some((v) => v.trim())) rows.push(r); r = []; c = ''; } else c += ch; } return rows;
}
const find = (H, res) => { for (const re of res) { const i = H.findIndex((k) => re.test(k)); if (i >= 0) return i; } return -1; };
// file → [{name, feats, note}]
export async function readLayer(file, { askCrs }) {
  const ext = (file.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '', base = file.name.replace(/\.[^.]+$/, ''); const bytes = () => file.arrayBuffer().then((b) => new Uint8Array(b)), one_ = (feats, note) => [{ name: base, feats, note }];
  if (ext === 'kml') return one_(kml(await file.text())); if (ext === 'gpx') return one_(gpx(await file.text()));
  if (ext === 'kmz') { const z = unzipSync(await bytes()), out = []; for (const k in z) if (/\.kml$/i.test(k)) out.push(...kml(strFromU8(z[k]))); return one_(out); }
  if (ext === 'geojson' || ext === 'json') { const t = await file.text(); let g = geojson(t); const m = /EPSG:+(\d+)/i.exec(g.crs), far = g.feats.some((f) => { const p = f.type === 'Point' ? f.c : f.c[0][0]; return Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90; }); let code = m ? +m[1] : null; if (far && !C.get(code)) code = await askCrs(`Sistema de ${file.name}`); if (far || (code && code !== 4326 && !C.isGeo(code))) { if (code === undefined || code === null) return null; g = geojson(t, conv(C.entry(code).def)); } return one_(g.feats); }
  if (ext === 'zip') { const out = []; for (const s of readShpZip(await bytes())) { let def = null, note = ''; if (s.prj) try { const q = crsFromWkt(s.prj); if (q) def = defOf(q); } catch { /* se pregunta */ } if (!def) { const c = await askCrs(`Sistema de ${s.name}`); if (c === undefined) continue; def = C.entry(c).def; } const P = conv(def), feats = []; for (const f of s.feats) { const name = nameOf(f.attrs); if (f.type === 'Point') feats.push({ type: 'Point', c: P(...f.c), name, attrs: f.attrs }); else if (f.type === 'MultiPoint') f.c.forEach((c) => feats.push({ type: 'Point', c: P(...c), name, attrs: f.attrs })); else feats.push({ type: f.type, c: f.c.map((r) => r.map((p) => P(...p))), name, attrs: f.attrs }); } out.push({ name: s.name, feats, note }); } if (!out.length) throw new Error('El .zip no trae ningún shapefile'); return out; }
  if (ext === 'csv' || ext === 'txt') {
    const R = csv(await file.text()), H = R[0].map((s) => s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()); const la = find(H, [/^lat(itud)?\s*wgs/, /^lat/, /^y_?wgs/]), lo = find(H, [/^lon(gitud)?\s*wgs/, /^(lon|lng)/, /^x_?wgs/]), n = find(H, [/^(norte|north|n|y|coord.*y|norting|northing)\b/, /norte|_y$/]), e = find(H, [/^(este|east|e|x|coord.*x|easting)\b/, /\beste|_x$/]), nm = find(H, [/^(nombre|name|punto|id|codigo|sitio)/]);
    let f; if (la >= 0 && lo >= 0) f = (r) => { const a = C.parseAngle(r[la]).v, b = C.parseAngle(r[lo]).v; return Number.isFinite(a) && Number.isFinite(b) ? [b, a] : null; }; else if (n >= 0 && e >= 0) { const c = await askCrs(`Sistema de ${file.name}`); if (c === undefined) return null; f = (r) => { const y = C.parseNumber(r[n]), x = C.parseNumber(r[e]); return Number.isFinite(x) && Number.isFinite(y) ? C.toLL(c, x, y) : null; }; } else throw new Error('No encontré columnas de coordenadas (Norte y Este, o Latitud y Longitud)');
    const out = []; let bad = 0; for (const r of R.slice(1)) { const c = f(r); if (!c) { bad++; continue; } out.push({ type: 'Point', c, name: nm >= 0 ? r[nm] : '', attrs: Object.fromEntries(R[0].map((k, i) => [k.trim(), r[i]])) }); } return one_(out, bad ? `${bad} filas sin coordenadas válidas se omitieron` : '');
  }
  throw new Error('Formato no soportado');
}
