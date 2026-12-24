import assert from 'node:assert/strict'; import test from 'node:test'; import { createRequire } from 'node:module'; import fs from 'node:fs';
import { field, decimalYear, declination } from '../src/core/geomag.js'; import { undulation } from '../src/core/geoid.js';
const require = createRequire(import.meta.url);
test('WMM2025 contra otra implementación (geomagnetism) en 500 puntos', () => {
  const g = require('geomagnetism'); const d = new Date('2026-12-24T12:00:00Z'); const m = g.model(d); let worst = 0;
  for (let i = 0; i < 500; i++) { const lat = -80 + (i * 37 % 160), lon = -180 + (i * 71 % 360); const a = field(lat, lon, 0, decimalYear(d)).decl, b = m.point([lat, lon]).decl; worst = Math.max(worst, Math.abs(((a - b + 540) % 360) - 180)); }
  assert.ok(worst < 0.02, 'peor ' + worst);
});
// Valores calculados con pygeomag; el de 80° N, 0° coincide con el publicado por la NOAA.
test('WMM2025 contra pygeomag', () => {
  const f = new URL('./wmm2025_ref.json', import.meta.url); let w = 0, n = 0;
  for (const [y, h, lat, lon, D, I, H, X, Y, Z, F] of JSON.parse(fs.readFileSync(f))) { const r = field(lat, lon, h, y); w = Math.max(w, Math.abs(r.X - X), Math.abs(r.Y - Y), Math.abs(r.Z - Z)); assert.ok(Math.abs(r.decl - D) < 0.02 && Math.abs(r.incl - I) < 0.02, `${y} ${lat} ${lon} ${r.decl} ${D}`); n++; }
  assert.ok(n > 10 && w < 1, `${n} casos, peor ${w} nT`);
});
test('geoide EGM96', () => {
  const e = require('egm96-universal/dist/egm96-universal.cjs.js'); let w = 0;
  for (let i = 0; i < 400; i++) { const lat = -4.5 + (i * 7.13 % 20), lon = -84 + (i * 3.77 % 17); w = Math.max(w, Math.abs(undulation(lat, lon) - e.meanSeaLevel(lat, lon))); }
  assert.ok(w < 0.05, 'peor ' + w); assert.ok(Math.abs(undulation(6.4685, -73.2617) - 13.37) < 0.05);
});
test('declinación en Santander', () => { const d = declination(6.4685, -73.2617, new Date('2026-12-24')); assert.ok(d < -9.4 && d > -9.7, String(d)); });
