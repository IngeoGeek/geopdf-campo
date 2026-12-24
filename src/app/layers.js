// Capas: registros propios, archivos importados (KML, KMZ, GPX, GeoJSON, SHP, CSV) y capas del PDF.
import * as db from './db.js';
import { h, icon, btn, iconBtn, sheet, toast, fail, toggle, pickFiles, ask } from './ui.js';
import { S, save, putLayer, delLayer, putMap, crs } from './state.js';
import { readLayer, ACCEPT } from './importers.js';
import { pickCrs } from './converter.js';

const COLORS = ['#C2185B', '#1769B0', '#2E7D32', '#C2410C', '#6B3FA0', '#00796B', '#A16207', '#37474F'];
export async function importLayers(files, map) {
  let n = 0, last = null; for (const f of files) try {
    const r = await readLayer(f, { askCrs: (t) => pickCrs(crs(), { title: t, map: true }) }); if (!r) continue;
    for (const l of r) { if (!l.feats.length) { toast(`${l.name} no trae geometrías`); continue; } last = { id: db.id(), name: l.name, color: COLORS[S.layers.length % COLORS.length], on: true, map: null, feats: l.feats, t: Date.now() }; await putLayer(last); n += l.feats.length; if (l.note) toast(l.note, { ms: 6000 }); }
  } catch (e) { fail(e, `No se pudo leer ${f.name}`); }
  if (n) { toast(`${n} ${n === 1 ? 'elemento importado' : 'elementos importados'}`, { kind: 'good', action: map?.F ? 'Ver' : null, onaction: () => zoomTo(last, map) }); } return n;
}
export function zoomTo(l, map) { if (!map?.F || !l) return; const x = [], y = []; for (const q of l.feats) for (const r of q.type === 'Point' ? [[q.c]] : q.c) for (const p of r) { const g = map.F.page(p[0], p[1]); if (g) { x.push(g[0]); y.push(g[1]); } } if (!x.length) return; const b = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; if (b[2] < 0 || b[3] < 0 || b[0] > map.m.w || b[1] > map.m.h) { toast('Esa capa queda fuera de este plano'); return; } map.setMode('free'); map.V.fit(b, { ms: 460, m: 40 }); }
export function layersSheet(map) {
  const show = { pts: true, tracks: true, meas: true, ...(S.set.show || {}) }, put = (k) => (v) => { show[k] = v; save({ show }); map.V.draw(); }, imp = h('div'), pdf = h('div'); let s;
  const draw = () => imp.replaceChildren(h('h3', null, 'Archivos importados'), ...S.layers.map((l) => h('div', { class: 'lrow' }, h('input', { type: 'color', value: l.color, 'aria-label': `Color de ${l.name}`, onchange: (e) => { l.color = e.target.value; putLayer(l); } }), h('button', { type: 'button', class: 'nm', onclick: async () => { await s.close(); zoomTo(l, map); } }, h('b', null, l.name), h('small', null, `${l.feats.length} ${l.feats.length === 1 ? 'elemento' : 'elementos'}`)), iconBtn(l.on === false ? 'eyeoff' : 'eye', l.on === false ? 'Mostrar' : 'Ocultar', { onclick: () => { l.on = l.on === false; putLayer(l).then(draw); } }), iconBtn('trash', 'Quitar la capa', { onclick: async () => { if (await ask({ title: `Quitar ${l.name}`, text: 'Se quita de la app. El archivo original no se toca.', ok: 'Quitar', danger: true })) { await delLayer(l.id); draw(); } } }))), !S.layers.length && h('p', { class: 'dim' }, 'Trae polígonos, vías o puntos y míralos sobre el plano. Acepta KML, KMZ, GPX, Shapefile en .zip, GeoJSON y CSV.'), btn('Importar un archivo', { ic: 'upload', cls: 'wide', onclick: async () => { const f = await pickFiles({ accept: ACCEPT, multiple: true }); if (f.length) { await importLayers(f, map); draw(); } } }));
  draw(); s = sheet({ title: 'Capas', tall: true, body: [h('h3', null, 'Tus registros'), toggle('Puntos', show.pts, put('pts')), toggle('Recorridos', show.tracks, put('tracks')), toggle('Mediciones', show.meas, put('meas')), toggle('Nombres', S.set.labels, (v) => { save({ labels: v }); map.V.draw(); }), toggle('Lo registrado en otros planos', S.set.others, (v) => { save({ others: v }); map.index(); map.V.draw(); }, 'Si cae dentro de este'), imp, pdf] });
  map.src.layerList().then((L) => { if (!L.length) return; const hid = new Set(map.m.hidden || []); let ch = false; pdf.replaceChildren(h('h3', null, 'Capas del PDF'), ...L.map((l) => (l.head ? h('h4', { style: { 'padding-left': l.lvl * 14 + 'px' } }, l.name) : toggle(l.name, l.on && !hid.has(l.id), (v) => { if (v) hid.delete(l.id); else hid.add(l.id); map.m.hidden = [...hid]; clearTimeout(ch); ch = setTimeout(() => { putMap(map.m); map.mountTiles(); }, 500); })))); }).catch(() => {});
}
export { icon };
