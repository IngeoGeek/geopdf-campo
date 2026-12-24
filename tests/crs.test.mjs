import fs from 'node:fs'; import assert from 'node:assert/strict'; import test from 'node:test';
import * as C from '../src/core/crs.js';
C.addCatalogue(JSON.parse(fs.readFileSync(new URL('../src/core/epsg.json', import.meta.url))));
test('coincide con PROJ en los sistemas de uso común', () => {
  let n = 0;
  for (const [code, lon, lat, x, y] of JSON.parse(fs.readFileSync(new URL('./epsg_vectors.json', import.meta.url)))) {
    const e = C.get(code); if (!e) continue; const bog = /307,304/.test(e.def);
    const p = C.fromLL(code, lon, lat), k = e.kind === 'g' ? 111320 : 1;
    assert.ok(Math.hypot(p[0] - x, p[1] - y) * k < (bog ? 20 : 0.02), `${code} ${p} vs ${x} ${y}`); n++;
  }
  assert.ok(n > 24);
});
test('valores reales validados antes en la app (FHD-161)', () => {
  const g = C.toLL(3116, 1035785.29, 1206893.17); const n = C.fromLL(9377, ...g);
  assert.ok(Math.abs(g[0] + 73.754) < 1e-6 && Math.abs(g[1] - 6.467) < 1e-6);
  assert.ok(Math.hypot(n[0] - 4916660.013, n[1] - 2272653.463) < 0.01);
});
test('ida y vuelta en datum Bogotá por región', () => {
  for (const [lon, lat] of [[-73.26, 6.47], [-75.5, 6.2], [-76.5, 3.4], [-74.2, 11.2], [-72.5, 7.9], [-77.2, 1.2], [-74.08, 4.6], [-72.2, 11.5]]) {
    const p = C.fromLL(21897, lon, lat), q = C.toLL(21897, ...p);
    assert.ok(Math.hypot(q[0] - lon, q[1] - lat) * 111320 < 0.5, `${lon} ${lat} ${q}`);
  }
});
test('lectura de coordenadas escritas a mano', () => {
  const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) < t, `${a} != ${b}`);
  near(C.parseNumber('1.035.785,29'), 1035785.29); near(C.parseNumber('1,035,785.29'), 1035785.29); near(C.parseNumber('1035785.29'), 1035785.29);
  near(C.parseNumber('1035785,29'), 1035785.29); near(C.parseNumber('1 035 785.29'), 1035785.29); near(C.parseNumber('1.035.785'), 1035785); near(C.parseNumber('-73,754'), -73.754);
  near(C.parseAngle('6°28\'01.2"N').v, 6.467); near(C.parseAngle('73 45 14.4 W').v, -73.754); near(C.parseAngle('73°45\'14,4"O').v, -73.754); near(C.parseAngle('-73.754').v, -73.754);
  assert.ok(Number.isNaN(C.parseAngle('6 75 10').v)); assert.ok(Number.isNaN(C.parseNumber('abc')));
  for (const t of ['6.467, -73.754', '6.467 -73.754', 'https://maps.google.com/?q=6.467,-73.754', 'https://www.google.com/maps/@6.467,-73.754,15z', '6°28\'01.2"N 73°45\'14.4"W', 'Lat: 6.467 Lon: -73.754', '6.467,-73.754']) {
    const s = C.splitPair(t, 4326); assert.ok(s, t); const r = C.parseFields(4326, s.a, s.b); near(r.lat, 6.467); near(r.lon, -73.754);
  }
  for (const t of ['E 1035785.29 N 1206893.17', 'N: 1.206.893,17 E: 1.035.785,29', '1035785.29, 1206893.17', 'X=1035785.29 Y=1206893.17', '1.035.785,29\t1.206.893,17']) {
    const s = C.splitPair(t, 3116); assert.ok(s, t); const r = C.parseFields(3116, s.a, s.b); near(r.lat, 6.467, 1e-5); near(r.lon, -73.754, 1e-5);
  }
});
test('búsqueda y formato', () => {
  assert.equal(C.search('21897')[0].code, 21897); assert.equal(C.search('bucaramanga', -73.1, 7.1)[0].code, 6248);
  assert.equal(C.search('origen nacional')[0].code, 9377); assert.equal(C.norm('EPSG:21892'), 21897);
  assert.equal(C.format(3116, -73.754, 6.467, { dec: 2 }).b, '1.035.785,29'); assert.equal(C.dms(-73.754, 'E', 'O'), '73°45\'14.4"O'); assert.equal(C.dms(6.99999999, 'N', 'S'), '7°00\'00.0"N');
});
