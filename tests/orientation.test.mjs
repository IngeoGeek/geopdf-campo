import assert from 'node:assert/strict'; import test from 'node:test'; import fs from 'node:fs';
import * as O from '../src/core/orientation.js'; import * as G from '../src/core/geodesy.js';
const D = Math.PI / 180, ref = JSON.parse(fs.readFileSync(new URL('./ref.json', import.meta.url)));
const mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const Rz = (t) => [[Math.cos(t), -Math.sin(t), 0], [Math.sin(t), Math.cos(t), 0], [0, 0, 1]], Rx = (t) => [[1, 0, 0], [0, Math.cos(t), -Math.sin(t)], [0, Math.sin(t), Math.cos(t)]], Ry = (t) => [[Math.cos(t), 0, Math.sin(t)], [0, 1, 0], [-Math.sin(t), 0, Math.cos(t)]];
// Ángulos W3C de un celular sostenido hacia el azimut h, levantado `up` grados y ladeado `roll` sobre su eje largo.
export function pose(h, up, roll) {
  const M = mul(mul(Rz(-h * D), Rx(up * D)), Ry(roll * D)); // terreno ← celular
  const beta = Math.asin(Math.max(-1, Math.min(1, M[2][1]))); let b = beta, a = Math.atan2(-M[0][1], M[1][1]), g = Math.atan2(-M[2][0], M[2][2]);
  if (M[2][2] < 0) { b = Math.PI - beta; a += Math.PI; g = Math.atan2(M[2][0], -M[2][2]); } // convención W3C: gamma en [−90, 90)
  return [((a / D) % 360 + 360) % 360, ((b / D + 540) % 360) - 180, g / D];
}
test('los ejes coinciden con la matriz de rotación del estándar', () => {
  for (const [a, b, g] of [[10, 20, 30], [200, -40, 70], [350, 120, -60]]) { const M = mul(mul(Rz(a * D), Rx(b * D)), Ry(g * D)), x = O.axes(a, b, g); for (let i = 0; i < 3; i++) { assert.ok(Math.abs(M[i][0] - x.x[i]) < 1e-12 && Math.abs(M[i][1] - x.y[i]) < 1e-12 && Math.abs(M[i][2] - x.z[i]) < 1e-12); } }
});
test('rumbo correcto con el celular acostado, inclinado y de pie', () => {
  let worst = 0; for (let h = 0; h < 360; h += 15) for (const up of [0, 20, 45, 60, 80, 90, 100]) worst = Math.max(worst, Math.abs(O.delta(O.heading(O.axes(...pose(h, up, 0))).h, h)));
  assert.ok(worst < 1e-6, String(worst));
});
test('pantalla girada (horizontal)', () => { // celular acostado con el borde superior al oeste: la pantalla mira al norte
  const ax = O.axes(...pose(270, 0, 0)); assert.ok(Math.abs(O.delta(O.heading(ax, 90).h, 0)) < 1e-6); const a2 = O.axes(...pose(90, 0, 0)); assert.ok(Math.abs(O.delta(O.heading(a2, 270).h, 0)) < 1e-6);
});
test('plano: celular apoyado sobre un estrato 125/42', () => {
  // normal hacia arriba inclinada hacia la dirección de buzamiento; el borde superior apunta buzamiento abajo
  for (const [dir, dip] of [[125, 42], [310, 8], [5, 85], [200, 60]]) { const p = O.plane(O.axes(...pose(dir, -dip, 0))); assert.ok(Math.abs(p.dip - dip) < 1e-6 && Math.abs(O.delta(p.dir, dir)) < 1e-6, JSON.stringify(p)); }
  assert.deepEqual(O.strikeDip(125, 42), { rumbo: 'N 35° E', buz: '42° SE' }); assert.deepEqual(O.strikeDip(230, 30), { rumbo: 'N 40° O', buz: '30° SO' });
});
test('línea: borde largo hundiéndose 25° hacia 210', () => { const l = O.line(O.axes(...pose(210, -25, 12))); assert.ok(Math.abs(l.plunge - 25) < 1e-6 && Math.abs(O.delta(l.trend, 210)) < 1e-6); });
test('posición del Sol contra astral', () => { for (const [t, az, el] of ref.sun) { const s = O.sun(new Date(t), 6.4685, -73.2617); assert.ok(Math.abs(O.delta(s.az, az)) < 0.3 && Math.abs(s.alt - el) < 0.1, `${t} ${s.az} ${az} ${s.alt} ${el}`); } });
test('distancias, azimutes y áreas contra PROJ (Geod)', () => {
  for (const [a, b, c, d, dist, az] of ref.inv) { const r = G.inverse(a, b, c, d); assert.ok(Math.abs(r.d - dist) < 0.001 && Math.abs(O.delta(r.az, az)) < 1e-6, `${r.d} ${dist}`); const q = G.direct(a, b, az, dist); assert.ok(Math.hypot(q[0] - c, q[1] - d) < 1e-8); }
  for (const [poly, A] of ref.area) assert.ok(Math.abs(G.areaOf(poly) / A - 1) < 1e-6);
});
