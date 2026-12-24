// Grabación de recorridos. Se guarda a medida que avanza: si el celular se apaga, se puede continuar.
import * as db from './db.js';
import { bus } from './ui.js';
import { gps, keepAwake } from './sensors.js';
import { S, putFeat, nextName } from './state.js';
import { dist } from '../core/geodesy.js';
import { native } from './native.js';

export const rec = { live: false, paused: false, t: null, ...bus() };
let off, tick, lastSave = 0, runT = 0;
const persist = (force) => { const n = Date.now(); if (!force && n - lastSave < 5000 && rec.t.pts.length % 5) return; lastSave = n; if (rec.t) db.put('kv', { ...rec.t, dur: elapsed() }, 'track').catch(console.error); };
export const elapsed = () => (rec.t ? rec.t.dur + (rec.live && !rec.paused ? Date.now() - runT : 0) : 0);
function add(p) {
  if (!rec.live || rec.paused || !p || gps.state !== 'ok' || p.acc > S.set.maxAcc) { rec.emit(); return; }
  const t = rec.t, q = t.pts, z = q.at(-1), n = [p.lon, p.lat, p.msl, p.acc, p.t, p.spd]; if (z && z[4] === p.t) return;
  if (t.brk || !z) { t.seg.push(q.length); t.brk = false; q.push(n); persist(true); rec.emit(); return; }
  const d = dist(z, n), dt = (p.t - z[4]) / 1000, min = Math.max(2.5, Math.min(12, p.acc * 0.5)); // quieto no suma metros
  if (d < min || (dt > 0 && d / dt > 70)) { rec.emit(); return; }
  t.dist += d; q.push(n); persist(); rec.emit();
}
async function run() { off?.(); off = gps.on(add); clearInterval(tick); tick = setInterval(() => rec.emit(), 1000); runT = Date.now(); keepAwake(true); await native?.trackStart?.(); add(gps.pos); }
export async function start() { rec.t = { id: db.id(), kind: 'track', map: S.map?.id || null, name: nextName('Recorrido'), t0: Date.now(), dur: 0, dist: 0, pts: [], seg: [], note: '' }; rec.live = true; rec.paused = false; gps.start(); persist(true); await run(); rec.emit(); }
export function pause() { rec.t.dur = elapsed(); rec.paused = true; rec.t.brk = true; persist(true); keepAwake(S.set.wake && !!S.map); native?.trackStop?.(); rec.emit(); }
export async function resume() { rec.paused = false; await run(); rec.emit(); }
export async function finish(keep = true) {
  const t = rec.t; if (!t) return null; t.dur = elapsed(); rec.live = rec.paused = false; off?.(); off = null; clearInterval(tick); rec.t = null; delete t.brk; native?.trackStop?.(); await db.del('kv', 'track'); keepAwake(S.set.wake && !!S.map);
  let r = null; if (keep && t.pts.length > 1) { t.t1 = t.pts.at(-1)[4] || Date.now(); r = await putFeat(t); } rec.emit(); return r;
}
export async function recover() { const t = await db.get('kv', 'track'); if (!t || !t.pts) return null; rec.t = t; rec.live = true; rec.paused = true; t.brk = true; rec.emit(); return t; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && rec.live) persist(true); });
addEventListener('pagehide', () => { if (rec.live) persist(true); });
