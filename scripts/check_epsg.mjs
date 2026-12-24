// Compara proj4js con PROJ para todo el catálogo; descarta lo que no coincida y escribe src/core/epsg.json
import fs from 'node:fs';
import proj4 from '../src/core/projx.js';
const rows = JSON.parse(fs.readFileSync('/tmp/epsg_raw.json')), vec = new Map(JSON.parse(fs.readFileSync('/tmp/epsg_vec.json')).map((v) => [v[0], v]));
const keep = [], bad = {}, worst = [];
for (const r of rows) {
  const [code, name, kind, p4] = r, v = vec.get(code);
  const why = (k) => { (bad[k] ||= []).push(`${code} ${name} ${p4.match(/\+proj=(\w+)/)[1]}`); };
  let def = p4.replace(/ \+wktext/, '');
  try {
    const c = proj4('+proj=longlat +datum=WGS84 +no_defs', def + ' +no_defs');
    const [x, y] = c.forward([v[1], v[2]]);
    const mpu = kind === 'g' ? 111320 : 1;
    const d = Math.hypot(x - v[3], y - v[4]) * mpu;
    if (!Number.isFinite(d)) { why('no finito'); continue; }
    if (d > 0.02) { why('difiere'); worst.push([d, code, name]); continue; }
    const [lo, la] = c.inverse([x, y]);
    const b = Math.hypot((lo - v[1]) * Math.cos(v[2] * Math.PI / 180), la - v[2]) * 111320;
    if (!(b < 0.05)) { why('inversa'); continue; }
    keep.push([code, name, def, r[4], kind]);
  } catch (e) { why('no soportado'); }
}
for (const k in bad) console.log(k, bad[k].length, bad[k].slice(0, 6).join(' | '));
console.log('verificados', keep.length, 'de', rows.length);
const col = keep.filter((k) => /MAGNA|Bogota 1975/.test(k[1])).length; console.log('Colombia', col);
fs.writeFileSync('src/core/epsg.json', JSON.stringify(keep.map(([c, n, d, b, k]) => [c, n, d, b, k])).replace(/\],\[/g, '],\n['));
const pick = new Set([3114, 3115, 3116, 3117, 3118, 9377, 21896, 21897, 21898, 21899, 4218, 4326, 4686, 32617, 32618, 32619, 32718, 3857, 11116, 6248, 6247, 6272, 24877, 24817, 29192, 5880, 27700, 2056, 25830, 26910, 2154]);
fs.writeFileSync('tests/epsg_vectors.json', JSON.stringify([...vec.values()].filter((v) => pick.has(v[0]))));
