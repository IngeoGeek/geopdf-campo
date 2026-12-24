// Georreferencia leída del PDF contra las coordenadas verdaderas que puso QGIS (25 puntos por plano).
import assert from 'node:assert/strict'; import test from 'node:test'; import fs from 'node:fs';
import { readPdf, solveManual, fromWorldFile } from '../src/core/georef.js'; import * as C from '../src/core/crs.js';
const D = new URL('./fixtures/', import.meta.url), T = JSON.parse(fs.readFileSync(new URL('truth.json', D))), open = (f, pw) => readPdf(new Uint8Array(fs.readFileSync(new URL(f, D))), pw), mm = (f, p) => { const q = f.page(p[2], p[3]); return Math.hypot(q[0] - p[0], q[1] - p[1]) * 25.4 / 72; };
C.addCatalogue(JSON.parse(fs.readFileSync(new URL('../src/core/epsg.json', import.meta.url))));
for (const [f, t] of Object.entries(T)) {
  if (f === 'q_nogeo.pdf') { test('sin coordenadas: ' + f, () => assert.equal(open(f).pages[0].frames.length, 0)); continue; }
  test(`posición y sistema: ${f}`, () => {
    const r = open(f, t.clave), q = r.pages[0].frames[0]; assert.ok(q, 'no leyó la georreferencia'); assert.equal(q.crs.code, +t.crs.replace('EPSG:', '')); assert.ok(!q.crs.guessed); assert.ok(Math.abs(q.scale / t.scale - 1) < 0.01, `escala ${q.scale} y era ${t.scale}`);
    // En datum Bogotá, QGIS usa una sola transformación para el país y la app usa la regional del IGAC: difieren unos metros.
    const bog = q.crs.code === 21897, w = Math.max(...t.pts.map((p) => mm(q, p))); assert.ok(w < (bog ? 1 : 0.1), `peor ${w.toFixed(3)} mm en la hoja`); if (bog) for (const p of t.pts) { const [E, N] = [q.A[0] * p[0] + q.A[1] * p[1] + q.A[2], q.A[3] * p[0] + q.A[4] * p[1] + q.A[5]]; assert.ok(Math.hypot(E - p[4], N - p[5]) < 1, 'coordenada de la grilla impresa (0,1 mm en la hoja)'); }
  });
}
test('una clave equivocada se detecta', () => { let r; try { r = open('v_clave.pdf', 'otra'); } catch { return; } assert.ok(r.locked); });
test('georreferencia manual y archivo de mundo', () => {
  const P = T['q_nogeo.pdf'].pts, e = C.entry(3116), crs = { code: 3116, name: e.name, def: e.def, kind: 'p' }, f = solveManual([0, 4, 24].map((i) => ({ x: P[i][0], y: P[i][1], E: P[i][4], N: P[i][5] })), crs, 1200, 900); assert.ok(Math.max(...P.map((p) => mm(f, p))) < 0.05);
  const w = fromWorldFile('2,5\n0\n0\n-2,5\n1086000\n1199000', crs, 1000, 800), g = C.toLL(3116, 1086000 + 2.5 * 499.5, 1199000 - 2.5 * 399.5), q = w.page(...g); assert.ok(Math.hypot(q[0] - 500, q[1] - 400) < 1e-3, q.join());
});
