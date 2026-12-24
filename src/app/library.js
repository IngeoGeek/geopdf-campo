// Pantalla de inicio: abrir planos, lista de planos y accesos a las herramientas.
import * as db from './db.js';
import { h, icon, btn, iconBtn, menu, sheet, toast, fail, pickFiles, ask, field } from './ui.js';
import { S, putMap, changed, crs, mapName } from './state.js';
import { readPdf, fromWorldFile } from '../core/georef.js';
import { PdfSource, ImageSource } from './source.js';
import { openMap } from './mapscreen.js';
import { openCompass } from './compass.js';
import { openConverter, pickCrs } from './converter.js';
import { openRecords } from './records.js';
import { openSettings, helpSheet } from './settings.js';
import { importLayers } from './layers.js';
import { deleteMap } from './mapinfo.js';
import { readBackup, restore, makeBackup } from './backup.js';
import { shareFiles } from './files.js';
import { rec, elapsed } from './track.js';
import * as fm from './fmt.js';
import * as C from '../core/crs.js';

const isImg = (f) => /^image\/(jpe?g|png|webp)/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name), isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name), isWorld = (f) => /\.(jgw|pgw|jpgw|pngw|wld|jpegw)$/i.test(f.name), isLayer = (f) => /\.(kml|kmz|gpx|geojson|json|csv)$/i.test(f.name) || (/\.zip$/i.test(f.name)), isBack = (f) => /\.geocampo$/i.test(f.name);

// Aviso de espera a pantalla completa. `say` lo vuelve a mostrar si se quitó para preguntar algo.
function progress(t) { const p = h('p', null, t), el = h('div', { class: 'busy', role: 'status' }, h('div', { class: 'spin', 'aria-hidden': 'true' }), p); document.body.append(el); return { say: (s) => { p.textContent = s; if (!el.isConnected) document.body.append(el); }, end: () => el.remove() }; }

export async function openFiles(files) {
  files = [...files]; if (!files.length) return; const back = files.find(isBack); if (back) { restoreFlow(back); return; } const plan = files.find((f) => isPdf(f) || isImg(f)); if (plan) { try { await addPlan(plan, files.find(isWorld)); } catch (e) { fail(e, 'No se pudo abrir el plano'); } return; }
  const l = files.filter(isLayer); if (l.length) { if (await importLayers(l, null)) toast('Capa lista: se ve al abrir un plano de esa zona'); return; } toast('Ese archivo no es un PDF, una imagen ni una capa conocida', { kind: 'bad' });
}
async function addPlan(file, world) {
  const same = S.maps.find((m) => m.file === file.name && m.size === file.size); if (same) { const r = await menu(`${same.name} ya está en tus planos`, [{ id: 'open', ic: 'map', label: 'Abrir el que ya tengo' }, { id: 'new', ic: 'plus', label: 'Agregarlo otra vez' }]); if (r === 'open') return openMap(same.id); if (r !== 'new') return null; }
  const p = progress('Leyendo el plano…'); try {
    const m = { id: db.id(), file: file.name, name: file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim(), size: file.size, created: Date.now(), opened: Date.now(), frames: [], active: 0, page: 0, hidden: [] }; let src; await new Promise((r) => setTimeout(r, 30));
    if (isPdf(file)) {
      const bytes = new Uint8Array(await file.arrayBuffer()); m.type = 'pdf'; src = new PdfSource(file, 0);
      for (;;) try { await src.open(m.password); break; } catch (e) { if (e?.name !== 'PasswordException') throw e?.name === 'InvalidPDFException' ? new Error('El PDF está dañado') : e; p.end(); m.password = await askPassword(m.password !== undefined); if (m.password === undefined) return null; p.say('Leyendo el plano…'); }
      let info; try { info = readPdf(bytes, m.password || ''); } catch (e) { console.warn(e); info = { pages: [] }; } m.pages = src.pages; const geo = info.pages.map((q, i) => [q, i]).filter(([q]) => q.frames.length); m.page = geo.length ? geo[0][1] : 0;
      if (m.pages > 1 && geo.length !== 1) { p.end(); const list = (geo.length ? geo : Array.from({ length: Math.min(60, m.pages) }, (_, i) => [info.pages[i], i])).slice(0, 60); const r = await menu('¿Qué página quieres usar?', list.map(([q, i]) => ({ id: String(i), ic: q?.frames.length ? 'map' : 'file', label: `Página ${i + 1}`, sub: q?.frames.length ? `Con coordenadas, ${fm.scale(q.frames[0].scale)}` : 'Sin coordenadas' }))); if (r === undefined) return null; m.page = +r; p.say('Leyendo el plano…'); }
      if (m.page) await src.select(m.page); const q = info.pages[m.page]; m.frames = (q?.frames || []).map((f) => JSON.parse(JSON.stringify(f.json()))); m.w = src.w; m.h = src.h; if (q && Math.abs(q.w - m.w) > 0.5 && m.frames.length) console.warn('tamaño de página distinto', q.w, m.w);
    } else { m.type = 'image'; src = new ImageSource(file); try { await src.open(); } catch { throw new Error('La imagen está dañada o no es JPG, PNG ni WebP'); } m.w = src.w; m.h = src.h; if (world) { p.end(); const c = await pickCrs(S.set.crs, { title: 'Sistema del archivo de mundo', map: false }); if (c !== undefined) { const e = C.entry(c), f = fromWorldFile(await world.text(), { code: e.code, name: e.name, def: e.def, kind: e.kind }, m.w, m.h); if (f) m.frames = [JSON.parse(JSON.stringify(f.json()))]; else toast('El archivo de mundo no es válido', { kind: 'bad' }); } } }
    p.say('Dibujando la vista general…'); const s = 1024 / Math.max(m.w, m.h), W = Math.ceil(m.w * s), H = Math.ceil(m.h * s), cv = await src.render(s, 0, 0, W, H), k = 360 / Math.max(W, H), th = h('canvas'); th.width = Math.round(W * k); th.height = Math.round(H * k); const c = th.getContext('2d', { alpha: false }); c.imageSmoothingQuality = 'high'; c.drawImage(cv, 0, 0, th.width, th.height); m.thumb = await new Promise((r) => th.toBlob(r, 'image/jpeg', 0.82)); src.close();
    p.say('Guardando en el celular…'); await db.put('files', { id: m.id, blob: new Blob([await file.arrayBuffer()], { type: file.type || 'application/pdf' }) }); await putMap(m); navigator.storage?.persist?.().catch(() => {}); p.end(); const scr = await openMap(m.id); if (!m.frames.length) toast('Este archivo no trae coordenadas', { action: 'Agregarlas', onaction: async () => (await import('./mapinfo.js')).startGeoref(scr), ms: 9000 }); return scr;
  } catch (e) { if (db.isFull(e)) throw new Error('No hay espacio en el celular'); throw e; } finally { p.end(); }
}
async function askPassword(again) { const i = h('input', { type: 'password', autocomplete: 'off' }); let v; const s = sheet({ title: 'El PDF tiene contraseña', body: [again && h('p', { class: 'msg' }, 'Esa no es. Inténtalo otra vez.'), field('Contraseña del PDF', i)], actions: [btn('Cancelar', { cls: 'ghost', onclick: () => s.close() }), btn('Abrir', { cls: 'primary', onclick: () => { v = i.value; s.close(); } })] }); i.focus(); await s.closed; return v; }
export async function restoreFlow(file) {
  try { const r = await readBackup(file), j = r.j, n = j.registros.length; if (!await ask({ title: 'Restaurar respaldo', text: `Trae ${j.planos.length} ${j.planos.length === 1 ? 'plano' : 'planos'}, ${n} ${n === 1 ? 'registro' : 'registros'} y ${j.fotos.length} ${j.fotos.length === 1 ? 'foto' : 'fotos'}, del ${fm.day(Date.parse(j.fecha))}. Se suma a lo que ya tienes; lo que coincida se reemplaza.`, ok: 'Restaurar' })) return; const p = progress('Restaurando…'); try { await restore(r, { onstep: (a, b) => p.say(`Restaurando ${a} de ${b}`), settings: !S.maps.length }); toast('Respaldo restaurado', { kind: 'good' }); } finally { p.end(); } } catch (e) { fail(e, 'No se pudo restaurar'); }
}
export async function backupFlow(maps, name = 'GeoPDF Campo respaldo') { const p = progress('Armando el respaldo…'); try { const b = await makeBackup({ maps, onstep: (a, n) => p.say(`Guardando ${a} de ${n}`) }); p.end(); const d = new Date(), f = `${name} ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.geocampo`; await shareFiles([new File([b], fm.fileName(f.replace('.geocampo', '')) + '.geocampo', { type: 'application/octet-stream' })]); } catch (e) { fail(e, 'No se pudo armar el respaldo'); } finally { p.end(); } }

export function library() {
  const list = h('div', { class: 'maps' }), recBar = h('button', { type: 'button', class: 'recbar', hidden: true, onclick: () => { const m = rec.t?.map && S.maps.find((q) => q.id === rec.t.map); if (m) openMap(m.id); else if (S.maps[0]) openMap(S.maps[0].id); else toast('Abre un plano para ver el recorrido'); } }), urls = [];
  const draw = () => {
    urls.splice(0).forEach((u) => URL.revokeObjectURL(u)); const M = S.maps.slice().sort((a, b) => b.opened - a.opened);
    list.replaceChildren(...(M.length ? M.map((m) => { const n = S.feats.filter((f) => f.map === m.id).length, f = m.frames[m.active || 0]; let u = null; if (m.thumb) { u = URL.createObjectURL(m.thumb); urls.push(u); } return h('div', { class: 'mrow' }, h('button', { type: 'button', class: 'mopen', onclick: () => openMap(m.id) }, h('span', { class: 'th' }, u ? h('img', { src: u, alt: '' }) : icon('map')), h('span', { class: 'ml' }, h('b', null, m.name), h('small', null, f ? `${f.crs.code ? C.shortName(f.crs.code) : f.crs.name}, ${fm.res(m, f)}` : 'Sin coordenadas'), h('small', null, `${n ? `${n} ${n === 1 ? 'registro' : 'registros'}, ` : ''}${fm.ago(m.opened)}`))), iconBtn('more', `Opciones de ${m.name}`, { onclick: () => mapMenu(m) })); }) : [h('div', { class: 'first' }, h('p', null, 'Abre un PDF georreferenciado de ArcMap, ArcGIS Pro o QGIS y verás tu posición encima, aun sin señal.'), h('div', { class: 'row' }, btn('Probar con un plano de ejemplo', { ic: 'play', onclick: demo }), btn('¿Cómo preparo mi PDF?', { ic: 'help', cls: 'ghost', onclick: helpSheet })))]));
  };
  async function mapMenu(m) { const r = await menu(m.name, [{ id: 'ren', ic: 'edit', label: 'Cambiar el nombre' }, { id: 'send', ic: 'share', label: 'Enviar plano y registros', sub: 'Para abrirlo en otro celular con esta app' }, { id: 'del', ic: 'trash', label: 'Borrar', danger: true }]); if (r === 'del') { if (await deleteMap(m)) toast('Plano borrado'); } else if (r === 'send') backupFlow([m.id], m.name); else if (r === 'ren') { const i = h('input', { type: 'text', value: m.name, maxlength: 90, autocomplete: 'off' }); const s = sheet({ title: 'Nombre del plano', body: field('Nombre', i), actions: [btn('Guardar', { cls: 'primary', onclick: async () => { m.name = i.value.trim() || m.name; await putMap(m); s.close(); } })] }); i.focus(); i.select(); } }
  async function demo() { const p = progress('Abriendo el ejemplo…'); try { const r = await fetch(new URL('./ejemplo.pdf', import.meta.url)); if (!r.ok) throw new Error('No está disponible sin conexión todavía'); const f = new File([await r.blob()], 'Plano de ejemplo.pdf', { type: 'application/pdf' }); p.end(); await addPlan(f); } catch (e) { fail(e, 'No se pudo abrir el ejemplo'); } finally { p.end(); } }
  const tool = (ic, t, fn) => h('button', { type: 'button', class: 'ltool', onclick: fn }, icon(ic), h('span', null, t));
  const el = h('main', { class: 'lib' }, h('header', { class: 'brand' }, h('div', { class: 'contour', 'aria-hidden': 'true' }), h('div', { class: 'bt' }, h('h1', null, 'GeoPDF Campo'), iconBtn('settings', 'Ajustes', { onclick: () => openSettings() })), h('button', { type: 'button', class: 'openbig', onclick: async () => openFiles(await pickFiles({ accept: 'application/pdf,.pdf,image/jpeg,image/png,.jgw,.pgw,.wld,.geocampo,.kml,.kmz,.gpx', multiple: true })) }, icon('open'), h('span', null, h('b', null, 'Abrir un plano'), h('small', null, 'PDF, JPG o PNG'))), h('div', { class: 'ltools' }, tool('compass', 'Brújula', () => openCompass({})), tool('convert', 'Convertidor', () => openConverter()), tool('list', 'Registro', () => openRecords({})))), recBar, h('section', { class: 'lb' }, h('h2', null, 'Tus planos'), list), h('footer', { class: 'credit' }, 'Creado por ', h('b', null, 'Osney Izaquita')));
  changed.on((k) => { if (k === 'maps' || k === 'feats') draw(); }); rec.on(() => { recBar.hidden = !rec.live; if (rec.live) recBar.replaceChildren(h('i', { class: 'dot' + (rec.paused ? ' off' : '') }), h('b', null, rec.paused ? 'Recorrido en pausa' : 'Grabando recorrido'), h('span', null, `${fm.time(elapsed())}, ${fm.dist(rec.t.dist)}`), icon('right')); }); draw();
  for (const n of ['dragover', 'drop']) addEventListener(n, (e) => { e.preventDefault(); if (n === 'drop' && e.dataTransfer?.files.length) openFiles(e.dataTransfer.files); }); return el;
}
export { crs, mapName };
