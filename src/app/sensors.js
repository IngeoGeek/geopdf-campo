// GPS, brújula y pantalla encendida.
import { bus } from './ui.js';
import { S, save } from './state.js';
import { axes, heading, plane, line, tilt, HeadingFilter, delta } from '../core/orientation.js';
import { declination } from '../core/geomag.js';
import { undulation } from '../core/geoid.js';
import { gridOffset } from '../core/crs.js';

const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// ── GPS ────────────────────────────────────────────────────────────────────
export const gps = { pos: null, last: null, state: 'off', ...bus(), watch: null, native: null, fails: 0 };
let staleT;
export function feed(c, t = Date.now()) {
  const lat = c.latitude, lon = c.longitude; if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const alt = Number.isFinite(c.altitude) ? c.altitude : null, N = undulation(lat, lon);
  // Android entrega altura elipsoidal; iOS ya la entrega sobre el nivel del mar.
  const msl = alt === null ? null : iOS ? alt : S.set.msl ? alt - N : alt;
  gps.pos = { lon, lat, acc: c.accuracy || 0, alt: alt === null ? null : iOS ? alt + N : alt, msl, vacc: c.altitudeAccuracy ?? null, spd: Number.isFinite(c.speed) ? c.speed : null, crs: Number.isFinite(c.heading) && c.speed > 0.7 ? c.heading : null, t };
  gps.last = gps.pos; gps.state = 'ok'; decl.for(lat, lon); gps.emit(gps.pos);
  // Se recuerda la zona (a 1 km) para tener la declinación correcta aunque el GPS no haya enganchado.
  const L = S.set.last; if (!L || Math.abs(L[0] - lon) > 0.1 || Math.abs(L[1] - lat) > 0.1) save({ last: [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100] });
  clearTimeout(staleT); staleT = setTimeout(() => { gps.state = 'stale'; gps.emit(gps.pos); }, 12000);
}
gps.start = () => {
  if (gps.watch !== null) return;
  if (!navigator.geolocation) { gps.state = 'none'; gps.emit(null); return; }
  gps.state = gps.pos ? 'stale' : 'search'; gps.fails = 0; gps.emit(gps.pos);
  const w = () => navigator.geolocation.watchPosition((p) => feed(p.coords, p.timestamp), (e) => {
    if (e.code === 1) { gps.state = 'denied'; navigator.geolocation.clearWatch(gps.watch); gps.watch = null; } else { gps.fails += e.code === 2 ? 2 : 1; if (!gps.pos || Date.now() - gps.pos.t > 15000) gps.state = gps.pos ? 'stale' : 'search'; } // nunca deja de buscar satélites
    gps.emit(gps.pos);
  }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  gps.watch = w();
};
gps.stop = () => { if (gps.watch !== null) navigator.geolocation.clearWatch(gps.watch); gps.watch = null; };
// Promedio de lecturas ponderado por su precisión.
export function average(secs, onstep) {
  const got = []; let stop; const off = gps.on((p) => { if (p && gps.state === 'ok' && got.at(-1)?.t !== p.t) { got.push(p); step(); } });
  const mean = () => { let w = 0, lo = 0, la = 0, z = 0, zw = 0; for (const p of got) { const q = 1 / Math.max(1, p.acc) ** 2; w += q; lo += p.lon * q; la += p.lat * q; if (p.alt !== null) { z += p.alt * q; zw += q; } } if (!w) return null; const lon = lo / w, lat = la / w, k = 111320; let v = 0; for (const p of got) v += ((p.lon - lon) * Math.cos(lat * Math.PI / 180) * k) ** 2 + ((p.lat - lat) * k) ** 2; const alt = zw ? z / zw : null; return { lon, lat, alt, msl: alt === null ? null : alt - (S.set.msl ? undulation(lat, lon) : 0), acc: Math.max(1, Math.min(...got.map((p) => p.acc))), sd: Math.sqrt(v / got.length), n: got.length, t: Date.now() }; };
  const step = () => onstep(mean(), got.length); const t0 = Date.now(); if (gps.state === 'ok' && gps.pos) { got.push(gps.pos); step(); }
  const done = new Promise((r) => { stop = () => { clearInterval(tm); off(); r(mean()); }; const tm = setInterval(() => { onstep(mean(), got.length, (Date.now() - t0) / 1000); if (Date.now() - t0 >= secs * 1000) stop(); }, 250); });
  return { done, stop: () => stop() };
}

// ── Declinación magnética del lugar. Mientras no hay posición usa un valor medio para Colombia ─
export const decl = { v: -8, lat: null, lon: null, for(lat, lon) { if (decl.lat !== null && Math.abs(lat - decl.lat) < 0.05 && Math.abs(lon - decl.lon) < 0.05) return; decl.lat = lat; decl.lon = lon; decl.v = declination(lat, lon, new Date()); } };

// ── Brújula ────────────────────────────────────────────────────────────────
const f = new HeadingFilter();
export const compass = { state: 'off', mag: null, ax: null, tilt: 0, upright: false, abs: false, acc: null, ...bus() };
let raf = 0, seen = 0, ring = [];
const notify = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; compass.emit(); }); };
const angle = () => screen.orientation?.angle ?? window.orientation ?? 0;
function onAbs(e) {
  if (e.alpha === null || e.alpha === undefined) return;
  if (e.type === 'deviceorientation' && !e.absolute) { onRel(e); return; }
  if (e.type === 'deviceorientation' && compass.abs === 'evt') return; // una sola fuente: evita que dos lecturas peleen
  if (e.type === 'deviceorientationabsolute') compass.abs = 'evt'; else compass.abs ||= 'flag';
  use(axes(e.alpha, e.beta || 0, e.gamma || 0), e.timeStamp);
}
function onIOS(e) {
  if (typeof e.webkitCompassHeading !== 'number' || e.webkitCompassHeading < 0) return onRel(e);
  // iOS da el azimut magnético del borde superior; se usa para orientar los ángulos relativos.
  compass.acc = e.webkitCompassAccuracy; compass.abs = 'ios'; use(axes(360 - e.webkitCompassHeading, e.beta || 0, e.gamma || 0), e.timeStamp);
}
function onRel(e) { if (compass.abs || e.beta === null) return; compass.ax = axes(e.alpha || 0, e.beta || 0, e.gamma || 0); compass.tilt = tilt(compass.ax); seen ||= performance.now(); if (compass.state === 'wait' && performance.now() - seen > 2500) compass.state = 'rel'; notify(); }
export function use(ax, t) {
  const q = heading(ax, angle()); if (compass.upright !== q.upright) compass.upright = q.upright;
  compass.ax = ax; compass.tilt = tilt(ax); compass.mag = f.push(q.h, t); compass.raw = q.h; compass.state = 'ok';
  ring.push({ t, z: ax.z, y: ax.y }); while (ring.length > 2 && t - ring[0].t > 1100) ring.shift();
  notify();
}
// Desde 2026 Chrome también trae requestPermission() (antes solo iPhone): si el permiso ya está dado responde sin preguntar;
// si no, exige un toque. En ese caso se pide con el primer toque de la persona dentro de la app.
let asking = false;
async function permit() {
  const f = DeviceOrientationEvent.requestPermission; if (typeof f !== 'function') return 'granted';
  try { return await DeviceOrientationEvent.requestPermission(true); } catch (e) { return e?.name === 'NotAllowedError' ? 'ask' : 'granted'; }
}
compass.start = async (gesture) => {
  if (compass.state === 'ok' || compass.on_) return compass.state;
  if (typeof DeviceOrientationEvent === 'undefined') { compass.state = 'none'; compass.emit(); return 'none'; }
  const p = await permit(); if (compass.on_) return compass.state;
  if (p !== 'granted') { compass.state = p === 'ask' ? 'ask' : 'denied'; compass.emit(); if (p === 'ask' && !asking) { asking = true; addEventListener('click', () => { asking = false; compass.start(true); }, { once: true, capture: true }); } return compass.state; }
  compass.on_ = true; compass.state = 'wait';
  if (iOS) addEventListener('deviceorientation', onIOS, true); else { addEventListener('deviceorientationabsolute', onAbs, true); addEventListener('deviceorientation', onAbs, true); }
  setTimeout(() => { if (compass.state === 'wait') { compass.state = compass.ax ? 'rel' : 'none'; compass.emit(); } }, 3500);
  compass.emit(); return compass.state;
};
// Rumbo respecto al norte verdadero, con la declinación del lugar y el ajuste de la persona.
compass.true = () => (compass.mag === null || compass.state !== 'ok' ? null : (compass.mag + decl.v + S.set.offset + 720) % 360);
compass.noise = () => f.noise;
// Calidad: buena, regular o mala, con la razón.
compass.quality = () => {
  if (compass.state !== 'ok') return { k: 'none', t: { wait: 'Esperando la brújula…', none: iOS || /android/i.test(navigator.userAgent) ? 'Este celular no entrega brújula' : 'Este equipo no tiene brújula', rel: 'Sin norte: el celular no tiene magnetómetro', ask: 'Toca para activar la brújula', denied: 'Sensores bloqueados. Toca para ver cómo activarlos', off: 'Brújula apagada' }[compass.state] };
  if (compass.acc !== null && compass.acc !== undefined && (compass.acc < 0 || compass.acc > 25)) return { k: 'bad', t: 'Calibra: muévelo haciendo un ocho' };
  const n = f.noise; if (n === null) return { k: 'ok', t: 'Midiendo…' };
  return n > 7 ? { k: 'bad', t: 'Inestable: aléjate de hierro y calibra' } : n > 3 ? { k: 'mid', t: 'Algo inestable' } : { k: 'ok', t: 'Estable' };
};
// Promedio del último segundo para medir planos y líneas.
export function structure(kind) {
  if (ring.length < 3) { if (!compass.ax || compass.state === 'ok') return null; const p = kind === 'linea' ? line(compass.ax) : plane(compass.ax); return { ...p, spread: 0, noNorth: true }; }
  const key = kind === 'linea' ? 'y' : 'z', m = [0, 0, 0]; const s0 = ring.at(-1)[key];
  for (const r of ring) { const v = r[key], s = v[0] * s0[0] + v[1] * s0[1] + v[2] * s0[2] < 0 ? -1 : 1; for (let i = 0; i < 3; i++) m[i] += s * v[i]; }
  const L = Math.hypot(...m); const u = m.map((v) => v / L), spread = Math.acos(Math.min(1, L / ring.length)) * 180 / Math.PI * 1.4, o = decl.v + S.set.offset, fix = (a) => (a + o + 720) % 360;
  if (kind === 'linea') { const l = line({ y: u }); return { plunge: l.plunge, trend: fix(l.trend), spread }; }
  const p = plane({ z: u }); return { dip: p.dip, dir: fix(p.dir), strike: fix(p.strike), spread };
}
// Azimut verdadero → azimut en la referencia elegida (verdadero, magnético o de cuadrícula).
export function refAz(az, lon = gps.pos?.lon, lat = gps.pos?.lat, code) { const n = S.set.north; if (n === 'mag') return (az - decl.v + 720) % 360; if (n === 'grid' && lon !== undefined) return (az + gridOffset(code, lon, lat) + 720) % 360; return (az + 360) % 360; }
export const refName = () => ({ true: 'norte verdadero', mag: 'norte magnético', grid: 'norte de cuadrícula' })[S.set.north];
export const setOffset = (o) => save({ offset: Math.abs(o) < 0.05 ? 0 : delta(o, 0) });

// ── Pantalla encendida ─────────────────────────────────────────────────────
let lock = null, want = false;
export async function keepAwake(on) { want = on; try { if (on && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { await lock.release(); lock = null; } } catch { lock = null; } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (want) keepAwake(true); f.reset(); } });
export { iOS };
