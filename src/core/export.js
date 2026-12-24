// Arma los archivos de salida a partir de los registros (puntos, recorridos y mediciones).
import { zipSync, strToU8 } from 'fflate';
import { fromLL, isGeo, shortName, longName, entry } from './crs.js';
import { prj } from './prj.js';
import { shpZip } from './shp.js';
import { xlsx } from './xlsx.js';
import { typeOf } from './types.js';
import { strikeDip, quadrant } from './orientation.js';

const X = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const iso = (t) => (t ? new Date(t).toISOString().slice(0, 19) + 'Z' : '');
const p2 = (n) => String(n).padStart(2, '0');
export const localDate = (t) => { if (!t) return ''; const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export const hms = (ms) => { const s = Math.round(ms / 1000), h = Math.floor(s / 3600); return `${h}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`; };
export const structText = (s) => { if (!s) return ''; if (s.k === 'linea') return `${Math.round(s.plunge)}° hacia ${String(Math.round(s.trend) % 360).padStart(3, '0')}°`; const q = strikeDip(s.dir, s.dip); return `${q.rumbo} / ${q.buz}`; };
export const split = (fs) => ({ points: fs.filter((f) => f.kind === 'point'), tracks: fs.filter((f) => f.kind === 'track'), measures: fs.filter((f) => f.kind === 'measure') });
const segs = (t) => { const s = t.seg?.length ? t.seg : [0]; return s.map((a, i) => t.pts.slice(a, s[i + 1] ?? t.pts.length)).filter((q) => q.length > 1); };
const src = { gps: 'GPS', avg: 'GPS promediado', map: 'Tocado en el plano', coord: 'Coordenada escrita', import: 'Importado' };

export function toXlsx(fs, code, { photos = {}, mapName = () => '' } = {}) {
  const { points, tracks, measures } = split(fs), g = isGeo(code), xy = (lo, la) => { const p = fromLL(code, lo, la); return g ? [p[1], p[0]] : [p[0], p[1]]; }, cf = g ? 'deg' : 'm2';
  const [h1, h2] = g ? ['Latitud', 'Longitud'] : ['Este (m)', 'Norte (m)'], sys = shortName(code), sheets = [];
  sheets.push({ name: 'Puntos', cols: [{ h: 'Nombre', w: 24 }, { h: 'Clase', w: 18 }, { h: `${h1} ${sys}`, w: 19, f: cf }, { h: `${h2} ${sys}`, w: 19, f: cf }, { h: 'Altura (m s. n. m.)', w: 11, f: 'd1' }, { h: 'Altura elipsoidal (m)', w: 11, f: 'd1' }, { h: 'Precisión (m)', w: 10, f: 'd1' }, { h: 'Latitud WGS 84', w: 14, f: 'deg' }, { h: 'Longitud WGS 84', w: 14, f: 'deg' }, { h: 'Fecha y hora', w: 17, f: 'date' }, { h: 'Origen', w: 17 }, { h: 'Azimut de la foto o visual (°)', w: 13, f: 'd1' }, { h: 'Fotos', w: 28 }, { h: 'Notas', w: 44, f: 'wrap' }, { h: 'Plano', w: 24 }],
    rows: points.map((p) => [p.name, typeOf(p.type).name, ...xy(p.lon, p.lat), p.msl, p.alt, p.acc, p.lat, p.lon, p.t ? new Date(p.t) : '', src[p.src] || '', p.hd, (photos[p.id] || []).join(', '), p.note, mapName(p.map)]) });
  const st = points.filter((p) => p.st);
  if (st.length) sheets.push({ name: 'Estructurales', cols: [{ h: 'Nombre', w: 24 }, { h: 'Elemento', w: 18 }, { h: `${h1} ${sys}`, w: 19, f: cf }, { h: `${h2} ${sys}`, w: 19, f: cf }, { h: 'Altura (m s. n. m.)', w: 11, f: 'd1' }, { h: 'Rumbo', w: 13 }, { h: 'Buzamiento', w: 13 }, { h: 'Rumbo, regla mano derecha (°)', w: 14, f: 'd1' }, { h: 'Dirección de buzamiento (°)', w: 14, f: 'd1' }, { h: 'Buzamiento (°)', w: 13, f: 'd1' }, { h: 'Tendencia (°)', w: 11, f: 'd1' }, { h: 'Inmersión (°)', w: 11, f: 'd1' }, { h: 'Fecha y hora', w: 17, f: 'date' }, { h: 'Notas', w: 40, f: 'wrap' }],
    rows: st.map((p) => { const s = p.st, l = s.k === 'linea', q = l ? null : strikeDip(s.dir, s.dip); return [p.name, s.cls || '', ...xy(p.lon, p.lat), p.msl, l ? '' : q.rumbo, l ? '' : q.buz, l ? '' : (s.dir + 270) % 360, l ? '' : s.dir, l ? '' : s.dip, l ? s.trend : '', l ? s.plunge : '', p.t ? new Date(p.t) : '', p.note]; }) });
  if (tracks.length) { sheets.push({ name: 'Recorridos', cols: [{ h: 'Nombre', w: 26 }, { h: 'Inicio', w: 17, f: 'date' }, { h: 'Fin', w: 17, f: 'date' }, { h: 'Duración', w: 11 }, { h: 'Distancia (m)', w: 13, f: 'm2' }, { h: 'Puntos', w: 9 }, { h: 'Altura mín. (m s. n. m.)', w: 12, f: 'd1' }, { h: 'Altura máx. (m s. n. m.)', w: 12, f: 'd1' }, { h: 'Notas', w: 40, f: 'wrap' }], rows: tracks.map((t) => { const z = t.pts.map((q) => q[2]).filter(Number.isFinite); return [t.name, new Date(t.t0), new Date(t.t1), hms(t.dur ?? t.t1 - t.t0), t.dist, t.pts.length, z.length ? Math.min(...z) : '', z.length ? Math.max(...z) : '', t.note]; }) });
    sheets.push({ name: 'Detalle recorridos', cols: [{ h: 'Recorrido', w: 26 }, { h: 'N.º', w: 7 }, { h: `${h1} ${sys}`, w: 19, f: cf }, { h: `${h2} ${sys}`, w: 19, f: cf }, { h: 'Altura (m s. n. m.)', w: 11, f: 'd1' }, { h: 'Precisión (m)', w: 10, f: 'd1' }, { h: 'Fecha y hora', w: 17, f: 'date' }], rows: tracks.flatMap((t) => t.pts.map((q, i) => [t.name, i + 1, ...xy(q[0], q[1]), q[2], q[3], q[4] ? new Date(q[4]) : ''])) }); }
  if (measures.length) sheets.push({ name: 'Mediciones', cols: [{ h: 'Nombre', w: 26 }, { h: 'Tipo', w: 12 }, { h: 'Longitud o perímetro (m)', w: 15, f: 'm2' }, { h: 'Área (m²)', w: 15, f: 'm2' }, { h: 'Área (ha)', w: 12, f: 'm2' }, { h: 'Vértices', w: 9 }, { h: 'Fecha y hora', w: 17, f: 'date' }, { h: 'Notas', w: 40, f: 'wrap' }], rows: measures.map((m) => [m.name, m.closed ? 'Área' : 'Distancia', m.len, m.closed ? m.area : '', m.closed ? m.area / 1e4 : '', m.pts.length, m.t ? new Date(m.t) : '', m.note]) });
  sheets.push({ name: 'Leeme', cols: [{ h: 'Dato', w: 30 }, { h: 'Valor', w: 80, f: 'wrap' }], rows: [['Generado con', 'GeoPDF Campo'], ['Fecha', localDate(Date.now())], ['Sistema de las coordenadas', longName(code)], ['Altura sobre el nivel del mar', 'Altura elipsoidal del GPS menos la ondulación del geoide EGM96'], ['Azimuts', 'Referidos al norte verdadero (declinación magnética WMM2025)'], ['Distancias y áreas', 'Calculadas sobre el elipsoide WGS 84, no sobre la cuadrícula'], ['Precisión', 'La que reporta el GPS del celular (radio con 68 % de confianza)']] });
  return xlsx(sheets);
}

const kmlColor = (h, a = 'ff') => a + h.slice(5, 7) + h.slice(3, 5) + h.slice(1, 3);
export function toKml(fs, { photos = {}, name = 'GeoPDF Campo' } = {}) {
  const { points, tracks, measures } = split(fs), used = [...new Set(points.map((p) => typeOf(p.type).id))], c3 = (q) => `${q[0].toFixed(7)},${q[1].toFixed(7)}${Number.isFinite(q[2]) ? ',' + q[2].toFixed(1) : ''}`;
  const desc = (p) => { const r = [['Clase', typeOf(p.type).name], ['Estructura', p.st ? `${p.st.cls || ''} ${structText(p.st)}`.trim() : ''], ['Altura', Number.isFinite(p.msl) ? `${p.msl.toFixed(1)} m s. n. m.` : ''], ['Precisión', p.acc ? `±${p.acc.toFixed(1)} m` : ''], ['Azimut', Number.isFinite(p.hd) ? `${p.hd.toFixed(0)}° (${quadrant(p.hd)})` : ''], ['Fecha', localDate(p.t)], ['Notas', p.note]].filter((q) => q[1]); return `<![CDATA[${(photos[p.id] || []).map((f) => `<p><img src="fotos/${f}" width="420"/></p>`).join('')}<table>${r.map(([a, b]) => `<tr><td><b>${X(a)}</b></td><td>${X(b).replace(/\n/g, '<br/>')}</td></tr>`).join('')}</table>]]>`; };
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><name>${X(name)}</name>
${used.map((u) => `<Style id="${u}"><IconStyle><color>${kmlColor(typeOf(u).color)}</color><scale>1.1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><scale>0.9</scale></LabelStyle></Style>`).join('\n')}
<Style id="ruta"><LineStyle><color>${kmlColor('#E85D00')}</color><width>4</width></LineStyle></Style><Style id="medida"><LineStyle><color>${kmlColor('#6B3FA0')}</color><width>3</width></LineStyle><PolyStyle><color>${kmlColor('#6B3FA0', '40')}</color></PolyStyle></Style>
${points.length ? `<Folder><name>Puntos</name>${points.map((p) => `<Placemark><name>${X(p.name)}</name><description>${desc(p)}</description><styleUrl>#${typeOf(p.type).id}</styleUrl>${p.t ? `<TimeStamp><when>${iso(p.t)}</when></TimeStamp>` : ''}<Point><coordinates>${c3([p.lon, p.lat, p.msl])}</coordinates></Point></Placemark>`).join('\n')}</Folder>` : ''}
${tracks.length ? `<Folder><name>Recorridos</name>${tracks.map((t) => `<Placemark><name>${X(t.name)}</name><description>${X(`${(t.dist / 1000).toFixed(2)} km en ${hms(t.dur ?? t.t1 - t.t0)}. ${t.note || ''}`)}</description><styleUrl>#ruta</styleUrl><MultiGeometry>${segs(t).map((s) => `<LineString><tessellate>1</tessellate><coordinates>${s.map((q) => c3([q[0], q[1], q[2]])).join(' ')}</coordinates></LineString>`).join('')}</MultiGeometry></Placemark>`).join('\n')}</Folder>` : ''}
${measures.length ? `<Folder><name>Mediciones</name>${measures.map((m) => `<Placemark><name>${X(m.name)}</name><description>${X(m.closed ? `Área ${(m.area / 1e4).toFixed(4)} ha, perímetro ${m.len.toFixed(1)} m` : `Longitud ${m.len.toFixed(1)} m`)}</description><styleUrl>#medida</styleUrl>${m.closed ? `<Polygon><outerBoundaryIs><LinearRing><coordinates>${[...m.pts, m.pts[0]].map(c3).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>` : `<LineString><tessellate>1</tessellate><coordinates>${m.pts.map(c3).join(' ')}</coordinates></LineString>`}</Placemark>`).join('\n')}</Folder>` : ''}
</Document></kml>`;
}
// files: {nombre: Uint8Array} con las fotos ya listas
export function toKmz(fs, opt = {}, files = {}) { const f = { 'doc.kml': strToU8(toKml(fs, opt)) }; for (const k in files) f['fotos/' + k] = [files[k], { level: 0 }]; return zipSync(f, { level: 6 }); }

export function toGpx(fs) {
  const { points, tracks, measures } = split(fs), ele = (z) => (Number.isFinite(z) ? `<ele>${z.toFixed(1)}</ele>` : '');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GeoPDF Campo" xmlns="http://www.topografix.com/GPX/1/1">
${points.map((p) => `<wpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">${ele(p.msl)}${p.t ? `<time>${iso(p.t)}</time>` : ''}<name>${X(p.name)}</name>${p.note || p.st ? `<desc>${X([structText(p.st), p.note].filter(Boolean).join('. '))}</desc>` : ''}<type>${X(typeOf(p.type).name)}</type></wpt>`).join('\n')}
${measures.map((m) => `<rte><name>${X(m.name)}</name>${[...m.pts, ...(m.closed ? [m.pts[0]] : [])].map((q) => `<rtept lat="${q[1].toFixed(7)}" lon="${q[0].toFixed(7)}"/>`).join('')}</rte>`).join('\n')}
${tracks.map((t) => `<trk><name>${X(t.name)}</name>${segs(t).map((s) => `<trkseg>${s.map((q) => `<trkpt lat="${q[1].toFixed(7)}" lon="${q[0].toFixed(7)}">${ele(q[2])}${q[4] ? `<time>${iso(q[4])}</time>` : ''}</trkpt>`).join('')}</trkseg>`).join('')}</trk>`).join('\n')}
</gpx>`;
}
export function toGeoJson(fs) {
  const { points, tracks, measures } = split(fs), r7 = (q) => [+q[0].toFixed(7), +q[1].toFixed(7), ...(Number.isFinite(q[2]) ? [+q[2].toFixed(1)] : [])], F = (g, p) => ({ type: 'Feature', geometry: g, properties: p });
  return JSON.stringify({ type: 'FeatureCollection', features: [
    ...points.map((p) => F({ type: 'Point', coordinates: r7([p.lon, p.lat, p.msl]) }, { nombre: p.name, clase: typeOf(p.type).name, notas: p.note || '', fecha: localDate(p.t), precision_m: p.acc ?? null, azimut: p.hd ?? null, ...(p.st ? { elemento: p.st.cls || '', buzamiento: p.st.dip ?? null, dir_buzamiento: p.st.dir ?? null, tendencia: p.st.trend ?? null, inmersion: p.st.plunge ?? null } : {}) })),
    ...tracks.map((t) => F({ type: 'MultiLineString', coordinates: segs(t).map((s) => s.map(r7)) }, { nombre: t.name, distancia_m: Math.round(t.dist * 10) / 10, inicio: localDate(t.t0), fin: localDate(t.t1), notas: t.note || '' })),
    ...measures.map((m) => F(m.closed ? { type: 'Polygon', coordinates: [[...m.pts, m.pts[0]].map(r7)] } : { type: 'LineString', coordinates: m.pts.map(r7) }, { nombre: m.name, longitud_m: m.len, area_m2: m.closed ? m.area : null, notas: m.note || '' }))] }, null, 1);
}
export function toCsv(fs, code) {
  const g = isGeo(code), q = (s) => { s = String(s ?? ''); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }, d = (v, n) => (Number.isFinite(v) ? v.toFixed(n).replace('.', ',') : '');
  const rows = [['Nombre', 'Clase', g ? 'Latitud' : 'Este', g ? 'Longitud' : 'Norte', 'Altura m s.n.m.', 'Precisión m', 'Latitud WGS84', 'Longitud WGS84', 'Fecha', 'Elemento', 'Dir. buzamiento', 'Buzamiento', 'Azimut', 'Notas']];
  for (const p of split(fs).points) { const c = fromLL(code, p.lon, p.lat); rows.push([p.name, typeOf(p.type).name, d(g ? c[1] : c[0], g ? 7 : 2), d(g ? c[0] : c[1], g ? 7 : 2), d(p.msl, 1), d(p.acc, 1), d(p.lat, 7), d(p.lon, 7), localDate(p.t), p.st?.cls, d(p.st?.dir, 1), d(p.st?.dip, 1), d(p.hd, 1), p.note]); }
  return '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\r\n');
}
// El .prj necesita la definición de ESRI; si el sistema no la tiene, se exporta en WGS 84 y se avisa.
export function shpCode(code) { const e = entry(code); return prj(e.code) ? { code: e.code, prj: prj(e.code), same: true } : e.wkt ? { code, prj: e.wkt, same: true } : { code: 4326, prj: prj(4326), same: false }; }
export function toShp(fs, code) {
  const { points, tracks, measures } = split(fs), s = shpCode(code), xy = (lo, la) => fromLL(s.code, lo, la), N = (k, n, d) => ({ k, t: 'N', n, d }), C = (k, n) => ({ k, t: 'C', n });
  const base = [C('NOMBRE', 80)], end = [C('FECHA', 19), C('NOTAS', 200)];
  return shpZip([
    { name: 'puntos', kind: 'point', fields: [...base, C('CLASE', 30), N('ESTE_LON', 16, 6), N('NORTE_LAT', 16, 6), N('ALTURA_MSN', 9, 1), N('PRECISION', 7, 1), C('ELEMENTO', 24), N('DIR_BUZ', 6, 1), N('BUZAMIENTO', 5, 1), N('RUMBO_RMD', 6, 1), N('TENDENCIA', 6, 1), N('INMERSION', 5, 1), N('AZIMUT', 6, 1), ...end],
      rows: points.map((p) => { const g = xy(p.lon, p.lat), t = p.st, pl = t && t.k !== 'linea'; return { geom: g, attrs: { NOMBRE: p.name, CLASE: typeOf(p.type).name, ESTE_LON: g[0], NORTE_LAT: g[1], ALTURA_MSN: p.msl, PRECISION: p.acc, ELEMENTO: t?.cls || '', DIR_BUZ: pl ? t.dir : NaN, BUZAMIENTO: pl ? t.dip : NaN, RUMBO_RMD: pl ? (t.dir + 270) % 360 : NaN, TENDENCIA: t && !pl ? t.trend : NaN, INMERSION: t && !pl ? t.plunge : NaN, AZIMUT: p.hd, FECHA: localDate(p.t), NOTAS: p.note } }; }) },
    { name: 'recorridos', kind: 'line', fields: [...base, N('DIST_M', 12, 1), C('DURACION', 12), ...end], rows: tracks.filter((t) => segs(t).length).map((t) => ({ geom: segs(t).map((q) => q.map((v) => xy(v[0], v[1]))), attrs: { NOMBRE: t.name, DIST_M: t.dist, DURACION: hms(t.dur ?? t.t1 - t.t0), FECHA: localDate(t.t0), NOTAS: t.note } })) },
    { name: 'mediciones_lineas', kind: 'line', fields: [...base, N('LONG_M', 14, 2), ...end], rows: measures.filter((m) => !m.closed).map((m) => ({ geom: [m.pts.map((v) => xy(v[0], v[1]))], attrs: { NOMBRE: m.name, LONG_M: m.len, FECHA: localDate(m.t), NOTAS: m.note } })) },
    { name: 'mediciones_areas', kind: 'polygon', fields: [...base, N('AREA_M2', 16, 2), N('AREA_HA', 14, 4), N('PERIM_M', 14, 2), ...end], rows: measures.filter((m) => m.closed).map((m) => ({ geom: [m.pts.map((v) => xy(v[0], v[1]))], attrs: { NOMBRE: m.name, AREA_M2: m.area, AREA_HA: m.area / 1e4, PERIM_M: m.len, FECHA: localDate(m.t), NOTAS: m.note } })) },
  ], s.prj);
}
