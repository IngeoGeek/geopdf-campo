import assert from 'node:assert/strict'; import test from 'node:test'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
import * as E from '../src/core/export.js'; import { readShpZip } from '../src/core/shp.js'; import { fromLL } from '../src/core/crs.js';
const t = Date.UTC(2026, 11, 24, 15, 0), P = (o) => ({ kind: 'point', type: 'punto', lon: -73.2617, lat: 6.4685, alt: 1250.4, msl: 1237, acc: 4.2, t, src: 'gps', ...o });
export const FS = [P({ id: 'a', name: 'Bocamina «Ñandú» & Cía. <1>', type: 'bocamina', note: 'Con agua; pH 4,5\nsegunda línea', hd: 123.4 }), P({ id: 'b', name: 'E-1', type: 'estructural', lon: -73.2621, st: { k: 'plano', dip: 42, dir: 125, cls: 'Manto de carbón' } }), P({ id: 'c', name: 'L-1', type: 'estructural', lat: 6.469, st: { k: 'linea', plunge: 12, trend: 210, cls: 'Estría' } }),
  { id: 'd', kind: 'track', name: 'Recorrido 1', t0: t, t1: t + 600000, dur: 540000, dist: 812.4, seg: [0, 3], pts: [[-73.26, 6.46, 1200, 4, t], [-73.261, 6.461, 1204, 5, t + 1e5], [-73.262, 6.462, 1210, 4, t + 2e5], [-73.263, 6.464, 1220, 4, t + 4e5], [-73.264, 6.465, 1230, 4, t + 6e5]] },
  { id: 'e', kind: 'measure', name: 'Lote', closed: true, len: 440, area: 12100.5, t, pts: [[-73.26, 6.46], [-73.259, 6.46], [-73.259, 6.461], [-73.26, 6.461]] }, { id: 'f', kind: 'measure', name: 'Frente', closed: false, len: 156.7, t, pts: [[-73.26, 6.46], [-73.259, 6.461]] }];
test('Excel, SHP, KMZ, GPX, GeoJSON y CSV se abren con otros programas', () => {
  const d = '/tmp/geotest'; fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(d + '/x.xlsx', E.toXlsx(FS, 9377, { photos: { a: ['foto1.jpg'] }, mapName: () => 'Plano' })); fs.writeFileSync(d + '/x.zip', E.toShp(FS, 9377)); fs.writeFileSync(d + '/x.kmz', E.toKmz(FS, { photos: { a: ['foto1.jpg'] } }, { 'foto1.jpg': new Uint8Array([255, 216, 255]) }));
  fs.writeFileSync(d + '/x.gpx', E.toGpx(FS)); fs.writeFileSync(d + '/x.geojson', E.toGeoJson(FS)); fs.writeFileSync(d + '/x.csv', E.toCsv(FS, 9377));
  if (process.env.EXTERNO) console.log(execFileSync('python3', [new URL('./check_formats.py', import.meta.url).pathname, d], { encoding: 'utf8' }));
  const s = readShpZip(new Uint8Array(fs.readFileSync(d + '/x.zip'))); assert.equal(s.length, 4); const p = s.find((q) => q.name === 'puntos'), e = fromLL(9377, -73.2617, 6.4685);
  assert.ok(Math.hypot(p.feats[0].c[0] - e[0], p.feats[0].c[1] - e[1]) < 1e-6); assert.equal(p.feats[0].attrs.NOMBRE, 'Bocamina «Ñandú» & Cía. <1>'); assert.equal(p.feats[1].attrs.DIR_BUZ, 125); assert.equal(s.find((q) => q.name === 'recorridos').feats[0].c.length, 2);
});
