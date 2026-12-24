import { h, $, toast, btn, sheet } from './ui.js';
import { S, save, load, applyTheme, catalogue, putFeat, VERSION } from './state.js';
import { library, openFiles } from './library.js';
import { initPwa, received } from './pwa.js';
import { initNative } from './native.js';
import { openCompass } from './compass.js';
import { decl } from './sensors.js';
import { openConverter } from './converter.js';
import * as T from './track.js';
import * as fm from './fmt.js';

async function boot() {
  try { await load(); } catch (e) { console.error(e); $('#app').replaceChildren(h('main', { class: 'fatal' }, h('h1', null, 'No se pudo abrir el almacenamiento'), h('p', null, 'La app guarda tus planos en el navegador. Si estás en modo incógnito, ábrela en una ventana normal.'), btn('Reintentar', { cls: 'primary', onclick: () => location.reload() }))); return; }
  if (S.set.last) decl.for(S.set.last[1], S.set.last[0]); applyTheme(); $('#app').replaceChildren(library()); document.documentElement.classList.add('ready');
  await initNative(); initPwa(); const f = await received(), q = new URLSearchParams(location.search).get('abrir'); if (f.length) openFiles(f);
  if (q) { history.replaceState(null, '', location.pathname); if (q === 'brujula') openCompass({}); else if (q === 'convertidor') openConverter(); } // accesos directos del ícono
  if ('launchQueue' in window) launchQueue.setConsumer(async (p) => { if (p.files?.length) openFiles(await Promise.all(p.files.map((q) => q.getFile()))); });
  const t = await T.recover(); if (t && !f.length) { const s = sheet({ title: 'Tienes un recorrido sin terminar', body: h('p', { class: 'prose' }, `${t.name}: ${fm.dist(t.dist)} en ${fm.time(t.dur)}, empezado ${fm.day(t.t0)}.`), actions: [btn('Guardar así', { onclick: async () => { await s.close(); const f = await T.finish(); toast(f ? 'Recorrido guardado' : 'Estaba vacío y se descartó', { kind: f ? 'good' : '' }); } }), btn('Continuar', { cls: 'primary', onclick: async () => { await s.close(); await T.resume(); } })] }); }
  setTimeout(() => catalogue().catch(() => {}), 4000);
}
if (__TEST__) Promise.all([import('./mapscreen.js'), import('./sensors.js'), import('../core/crs.js')]).then(([m, s, c]) => { window.__app = { S, T, VERSION, save, putFeat }; window.__map = () => m.cur; window.__sens = () => s; window.__C = c; });
boot();
