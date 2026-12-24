// Respaldo completo (.geocampo): planos, registros, fotos, capas y ajustes en un solo archivo.
import { Zip, ZipPassThrough, strToU8, inflateSync } from 'fflate';
import * as db from './db.js';
import { S, VERSION, load, changed } from './state.js';

export async function makeBackup({ maps = null, onstep } = {}) {
  const M = maps ? S.maps.filter((m) => maps.includes(m.id)) : S.maps, F = maps ? S.feats.filter((f) => maps.includes(f.map)) : S.feats, parts = []; let err = null; const zip = new Zip((e, d) => { if (e) err = e; else parts.push(new Blob([d])); });
  const add = async (name, blob) => { const f = new ZipPassThrough(name); zip.add(f); const st = 4 << 20; for (let o = 0; o < blob.size; o += st) f.push(new Uint8Array(await blob.slice(o, o + st).arrayBuffer()), false); f.push(new Uint8Array(0), true); };
  const photos = []; for (const f of F) for (const id of f.photos || []) { const p = await db.get('photos', id); if (p) photos.push(p); } const total = M.length + photos.length; let n = 0;
  const j = { app: 'geopdf-campo', formato: 1, version: VERSION, fecha: new Date().toISOString(), ajustes: maps ? null : S.set, planos: M.map(({ thumb, ...m }) => m), registros: F, capas: maps ? S.layers.filter((l) => maps.includes(l.map)) : S.layers, fotos: photos.map(({ blob, ...p }) => p) };
  await add('respaldo.json', new Blob([strToU8(JSON.stringify(j))])); for (const m of M) { const f = await db.get('files', m.id); if (f) await add(`planos/${m.id}`, f.blob); if (m.thumb) await add(`miniaturas/${m.id}`, m.thumb); onstep?.(++n, total); } for (const p of photos) { await add(`fotos/${p.id}.jpg`, p.blob); onstep?.(++n, total); } zip.end(); if (err) throw err; return new Blob(parts, { type: 'application/zip' });
}
// Lee el índice del zip sin cargar todo el archivo en memoria.
async function index(blob) {
  const tail = new Uint8Array(await blob.slice(Math.max(0, blob.size - 70000)).arrayBuffer()), v = new DataView(tail.buffer); let p = tail.length - 22; while (p >= 0 && v.getUint32(p, true) !== 0x06054b50) p--; if (p < 0) throw new Error('No es un respaldo de GeoPDF Campo'); const n = v.getUint16(p + 10, true), size = v.getUint32(p + 12, true), off = v.getUint32(p + 16, true), d = new Uint8Array(await blob.slice(off, off + size).arrayBuffer()), w = new DataView(d.buffer), out = {}; let o = 0;
  for (let i = 0; i < n; i++) { const m = w.getUint16(o + 10, true), cs = w.getUint32(o + 20, true), nl = w.getUint16(o + 28, true), xl = w.getUint16(o + 30, true), cl = w.getUint16(o + 32, true), lo = w.getUint32(o + 42, true), name = new TextDecoder().decode(d.subarray(o + 46, o + 46 + nl)); out[name] = async (type) => { const lh = new DataView(await blob.slice(lo, lo + 30).arrayBuffer()), s = lo + 30 + lh.getUint16(26, true) + lh.getUint16(28, true), b = blob.slice(s, s + cs, type); return m === 0 ? b : new Blob([inflateSync(new Uint8Array(await b.arrayBuffer()))], { type }); }; o += 46 + nl + xl + cl; } return out;
}
export async function readBackup(blob) { const z = await index(blob); if (!z['respaldo.json']) throw new Error('No es un respaldo de GeoPDF Campo'); const j = JSON.parse(await (await z['respaldo.json']()).text()); if (j.app !== 'geopdf-campo') throw new Error('No es un respaldo de GeoPDF Campo'); return { z, j }; }
export async function restore({ z, j }, { onstep, settings } = {}) {
  const total = j.planos.length + j.fotos.length; let n = 0; const copy = async (b) => new Blob([await b.arrayBuffer()], { type: b.type });
  for (const m of j.planos) { const f = z[`planos/${m.id}`]; if (f) { await db.put('files', { id: m.id, blob: await copy(await f(m.type === 'image' ? 'image/jpeg' : 'application/pdf')) }); const t = z[`miniaturas/${m.id}`]; await db.put('maps', { ...m, thumb: t ? await copy(await t('image/jpeg')) : null }); } onstep?.(++n, total); }
  for (const p of j.fotos) { const f = z[`fotos/${p.id}.jpg`]; if (f) await db.put('photos', { ...p, blob: await copy(await f('image/jpeg')) }); onstep?.(++n, total); } for (const f of j.registros) await db.put('features', f); for (const l of j.capas || []) await db.put('layers', l); if (settings && j.ajustes) await db.put('kv', j.ajustes, 'set'); await load(); for (const k of ['maps', 'feats', 'layers', 'set']) changed.emit(k);
}
