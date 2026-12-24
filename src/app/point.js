// Ficha de un registro: punto (con fotos y dato estructural), recorrido o medición.
import * as db from './db.js';
import { h, icon, btn, iconBtn, sheet, ask, toast, fail, pickFiles, field, copyText } from './ui.js';
import { S, putFeat, delFeats, crs, mapName } from './state.js';
import { storePhoto, shareFiles, stamped } from './files.js';
import * as fm from './fmt.js';
import * as C from '../core/crs.js';
import { TYPES, typeOf, STRUCT, STRUCT_LINE } from '../core/types.js';
import { structText } from '../core/export.js';
import { quadrant } from '../core/orientation.js';
import { coordSheet, two } from './converter.js';
import { exportSheet } from './records.js';
import { gps, refAz } from './sensors.js';
import { inverse } from '../core/geodesy.js';

export async function addPhoto(f, { camera, hd } = {}) {
  const [file] = await pickFiles({ accept: 'image/*', capture: camera ? 'environment' : undefined }); if (!file) return null;
  try { const id = await storePhoto(file, { f: f?.id, hd }); if (f) { f.photos = [...(f.photos || []), id]; await putFeat(f); } return id; } catch (e) { fail(e, db.isFull(e) ? 'No hay espacio para la foto' : 'No se pudo guardar la foto'); return null; }
}
export async function openPoint(f, map, { fresh } = {}) {
  if (!S.feats.some((q) => q.id === f.id)) return; let s; const wait = {}; const later = () => { clearTimeout(wait.t); wait.t = setTimeout(() => putFeat(f), 250); }, flush = () => { if (wait.t) { clearTimeout(wait.t); wait.t = 0; if (S.feats.some((q) => q.id === f.id)) putFeat(f); } };
  const name = h('input', { type: 'text', value: f.name, maxlength: 80, autocomplete: 'off', enterkeyhint: 'done', oninput: (e) => { f.name = e.target.value.trim() || 'Sin nombre'; later(); } }), note = h('textarea', { rows: 2, maxlength: 2000, placeholder: 'Descripción, observaciones…', oninput: (e) => { f.note = e.target.value; later(); } }); note.value = f.note || '';
  const code = typeof crs() === 'string' && !map ? S.set.crs : crs(), body = [field('Nombre', name)];
  if (f.kind === 'point') {
    const chips = h('div', { class: 'types', role: 'radiogroup', 'aria-label': 'Clase' }), paint = () => [...chips.children].forEach((b) => b.setAttribute('aria-checked', b.dataset.v === f.type)); for (const t of TYPES) { if (t.id === 'estructural' && !f.st) continue; chips.append(h('button', { type: 'button', role: 'radio', 'data-v': t.id, style: { '--c': t.color }, onclick: () => { f.type = t.id; paint(); later(); map?.V.draw(); } }, h('i', null, icon(t.icon)), t.name)); } paint();
    if (f.st) { const l = f.st.k === 'linea', sel = h('select', { onchange: (e) => { f.st.cls = e.target.value; later(); } }, (l ? STRUCT_LINE : STRUCT).map((q) => h('option', { value: q }, q))); sel.value = f.st.cls || sel.options[0].value; body.push(h('div', { class: 'stbox' }, h('b', null, structText(f.st)), h('small', null, l ? `Tendencia ${fm.az(f.st.trend)}, inmersión ${Math.round(f.st.plunge)}°` : `Dirección de buzamiento ${fm.az(f.st.dir)}, buzamiento ${Math.round(f.st.dip)}°`)), field('Elemento medido', sel)); } else body.push(h('div', { class: 'fld' }, h('span', null, 'Clase'), chips));
    const ph = h('div', { class: 'photos' }), draw = async () => { const el = []; for (const id of f.photos || []) { const p = await db.get('photos', id); if (!p) continue; const u = URL.createObjectURL(p.blob); el.push(h('button', { type: 'button', class: 'ph', 'aria-label': 'Ver la foto', onclick: () => photoView(f, id, draw) }, h('img', { src: u, alt: '', onload: () => URL.revokeObjectURL(u) }))); } ph.replaceChildren(...el, h('button', { type: 'button', class: 'ph add', onclick: async () => { if (await addPhoto(f, { camera: true })) draw(); } }, icon('camera'), 'Tomar'), h('button', { type: 'button', class: 'ph add', onclick: async () => { if (await addPhoto(f, {})) draw(); } }, icon('image'), 'Elegir')); }; draw();
    body.push(h('div', { class: 'fld' }, h('span', null, 'Fotos'), ph), field('Notas', note)); const g = C.format(code, f.lon, f.lat, { dec: 2, geo: S.set.geo }), dl = [[C.shortName(code), h('button', { type: 'button', class: 'lnk', onclick: () => coordSheet(f, map) }, two(g))]];
    if (Number.isFinite(f.msl)) dl.push(['Altura', `${C.num(f.msl, 1)} m s. n. m.`]); if (f.acc) dl.push(['Precisión', `±${C.num(Math.max(1, f.acc), 1)} m${f.n ? `, promedio de ${f.n} lecturas` : ''}`]); if (Number.isFinite(f.hd)) dl.push(['Vista', `${fm.az(f.hd)} (${quadrant(f.hd)})`]); if (gps.pos) { const r = inverse(gps.pos.lon, gps.pos.lat, f.lon, f.lat); dl.push(['Desde aquí', `${fm.dist(r.d)}, ${fm.az(refAz(r.az, gps.pos.lon, gps.pos.lat, code))}`]); } dl.push(['Fecha', fm.day(f.t)]); if (f.map && (!map || map.m.id !== f.map)) dl.push(['Plano', mapName(f.map) || 'Borrado']);
    body.push(h('dl', { class: 'dl' }, dl.map(([a, b]) => [h('dt', null, a), h('dd', null, b)])));
  } else {
    const dl = f.kind === 'track' ? (() => { const z = f.pts.map((q) => q[2]).filter(Number.isFinite), d = f.dur ?? f.t1 - f.t0; return [['Distancia', fm.dist(f.dist)], ['Duración', fm.time(d)], ['Velocidad media', `${C.num(f.dist / Math.max(1, d / 1000) * 3.6, 1)} km/h`], z.length && ['Altura', `${C.num(Math.min(...z), 0)} a ${C.num(Math.max(...z), 0)} m s. n. m.`], ['Puntos', C.num(f.pts.length)], ['Inicio', fm.day(f.t0)]].filter(Boolean); })() : [f.closed && ['Área', `${fm.area(f.area)}${f.area < 1e4 ? ` (${C.num(f.area / 1e4, 4)} ha)` : ` (${C.num(f.area, 0)} m²)`}`], [f.closed ? 'Perímetro' : 'Longitud', fm.dist(f.len)], ['Vértices', f.pts.length], ['Fecha', fm.day(f.t)]].filter(Boolean);
    body.push(h('dl', { class: 'dl strong' }, dl.map(([a, b]) => [h('dt', null, a), h('dd', null, b)])), field('Notas', note));
  }
  const del = iconBtn('trash', 'Borrar', { cls: 'danger', onclick: async () => { const nf = f.photos?.length; if (nf && !await ask({ title: `Borrar ${f.name}`, text: `Tiene ${nf} ${nf === 1 ? 'foto' : 'fotos'}.`, ok: 'Borrar', danger: true })) return; clearTimeout(wait.t); wait.t = 0; await s.close(); const undo = await delFeats([f.id]); toast(`${f.name} borrado`, { action: 'Deshacer', onaction: undo }); } });
  s = sheet({ title: { point: fresh ? 'Punto guardado' : 'Punto', track: 'Recorrido', measure: 'Medición' }[f.kind], body, tall: false, actions: [del, iconBtn('share', 'Exportar', { onclick: () => exportSheet([f], f.name) }), f.kind === 'point' && map && !fresh ? btn('Ir aquí', { ic: 'nav', onclick: async () => { await s.close(); map.setDest({ lon: f.lon, lat: f.lat, name: f.name }); } }) : f.kind !== 'point' && map && btn('Ver', { ic: 'map', onclick: async () => { await s.close(); const a = map.pageOf(f.pts), x = [], y = []; for (let i = 0; i < a.length; i += 2) { x.push(a[i]); y.push(a[i + 1]); } map.setMode('free'); map.V.fit([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)], { ms: 460, m: 60 }); } }), btn('Listo', { cls: 'primary', onclick: () => s.close() })], onclose: flush });
  await s.closed;
}
async function photoView(f, id, redraw) {
  const p = await db.get('photos', id); if (!p) return; const show = async () => { const b = S.set.stamp ? await stamped(p, f) : p.blob; img.src = URL.createObjectURL(b); return b; }, img = h('img', { class: 'full', alt: `Foto de ${f.name}` }); let b = await show();
  const s = sheet({ title: f.name, tall: true, body: img, actions: [iconBtn('trash', 'Borrar la foto', { cls: 'danger', onclick: async () => { if (!await ask({ title: 'Borrar la foto', text: 'No se puede deshacer.', ok: 'Borrar', danger: true })) return; await db.del('photos', id); f.photos = f.photos.filter((q) => q !== id); await putFeat(f); await s.close(); redraw(); } }), btn('Compartir', { ic: 'share', cls: 'primary', onclick: () => shareFiles([new File([b], fm.fileName(f.name) + '.jpg', { type: 'image/jpeg' })], f.name) })], onclose: () => URL.revokeObjectURL(img.src) });
}
export { copyText, typeOf };
