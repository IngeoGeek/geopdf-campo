// Ajustes y datos compartidos entre pantallas.
import * as db from './db.js';
import { bus } from './ui.js';
import * as C from '../core/crs.js';

export const VERSION = __VERSION__;
const DEF = { crs: 9377, useMapCrs: true, geo: 'dec', north: 'true', theme: 'auto', wake: true, offset: 0, msl: true, others: true, labels: true, tape: true, stamp: true, person: '', recent: [], maxAcc: 30 };
export const S = { set: { ...DEF }, feats: [], maps: [], layers: [], map: null, frame: null };
export const changed = bus(); // 'set' | 'feats' | 'layers' | 'maps'

export async function load() {
  await db.open();
  S.set = { ...DEF, ...((await db.get('kv', 'set')) || {}) };
  [S.feats, S.maps, S.layers] = await Promise.all([db.all('features'), db.all('maps'), db.all('layers')]);
  S.maps.sort((a, b) => b.opened - a.opened);
}
export function save(p) { Object.assign(S.set, p); db.put('kv', JSON.parse(JSON.stringify(S.set)), 'set').catch(console.error); changed.emit('set', p); }
export async function putFeat(f) { await db.put('features', f); const i = S.feats.findIndex((q) => q.id === f.id); if (i < 0) S.feats.push(f); else S.feats[i] = f; changed.emit('feats'); return f; }
export async function delFeats(ids) {
  const s = new Set(ids), gone = S.feats.filter((f) => s.has(f.id)), ph = [];
  for (const f of gone) { for (const p of f.photos || []) { const q = await db.get('photos', p); if (q) ph.push(q); await db.del('photos', p); } await db.del('features', f.id); }
  S.feats = S.feats.filter((f) => !s.has(f.id)); changed.emit('feats');
  return async () => { for (const q of ph) await db.put('photos', q); for (const f of gone) { await db.put('features', f); S.feats.push(f); } changed.emit('feats'); };
}
export async function putMap(m) { await db.put('maps', m); const i = S.maps.findIndex((q) => q.id === m.id); if (i < 0) S.maps.unshift(m); else S.maps[i] = m; changed.emit('maps'); }
export const mapName = (id) => S.maps.find((m) => m.id === id)?.name || '';
export async function putLayer(l) { await db.put('layers', l); const i = S.layers.findIndex((q) => q.id === l.id); if (i < 0) S.layers.push(l); else S.layers[i] = l; changed.emit('layers'); }
export async function delLayer(id) { await db.del('layers', id); S.layers = S.layers.filter((l) => l.id !== id); changed.emit('layers'); }

// Sistema en que se muestran las coordenadas: el del plano abierto o el que la persona fijó.
export function crs() {
  if (S.set.useMapCrs && S.frame) { const c = S.frame.crs; if (c.code) return c.code; if (!C.entry('mapa:' + S.map.id).custom) C.custom('mapa:' + S.map.id, c.name, S.frame.def, c.kind); return 'mapa:' + S.map.id; }
  return S.set.crs;
}
export function remember(code) { if (typeof code !== 'number') return; const r = [code, ...S.set.recent.filter((c) => c !== code)].slice(0, 6); save({ recent: r }); }
export const nextName = (base) => { const re = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' (\\d+)$'); let n = 0; for (const f of S.feats) { const m = re.exec(f.name || ''); if (m) n = Math.max(n, +m[1]); } return `${base} ${n + 1}`; };

// Tema: claro para sol directo, oscuro para noche o bajo tierra.
const mq = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme() { const t = S.set.theme === 'auto' ? (mq.matches ? 'noche' : 'sol') : S.set.theme; document.documentElement.dataset.theme = t; document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'noche' ? '#0D171B' : '#00525B'); changed.emit('theme'); }
mq.addEventListener('change', applyTheme);
let cat;
export const catalogue = () => (cat ||= fetch(new URL('./epsg.json', import.meta.url)).then((r) => r.json()).then(C.addCatalogue).catch((e) => { cat = null; throw e; }));
