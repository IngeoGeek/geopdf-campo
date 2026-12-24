// Genera src/core/wmm.js (coeficientes WMM2025) y src/core/geoid-data.js (EGM96 recortado) a partir de paquetes públicos.
import fs from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const w = require('geomagnetism/data/wmm-2025.json');
fs.writeFileSync('src/core/wmm.js', `// World Magnetic Model 2025 (NOAA/BGS), dominio público. Válido de 2025,0 a 2030,0.\nexport default ${JSON.stringify({ epoch: w.epoch ?? 2025, g: w.main_field_coeff_g, h: w.main_field_coeff_h, dg: w.secular_var_coeff_g, dh: w.secular_var_coeff_h })};\n`);
const { meanSeaLevel } = require('egm96-universal/dist/egm96-universal.cjs.js');
const grid = (lat0, lat1, lon0, lon1, st) => { const nr = Math.round((lat1 - lat0) / st) + 1, nc = Math.round((lon1 - lon0) / st) + 1; const a = new Int16Array(nr * nc); for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) { let lo = lon0 + c * st; if (lo > 180) lo -= 360; a[r * nc + c] = Math.round(meanSeaLevel(Math.max(-90, Math.min(90, lat0 + r * st)), lo) * 100); } return { lat0, lon0, st, nr, nc, d: Buffer.from(a.buffer).toString('base64') }; };
const col = grid(-5, 16, -85, -66, 0.25), glo = grid(-90, 90, -180, 180, 2.5);
fs.writeFileSync('src/core/geoid-data.js', `// Ondulación del geoide EGM96 (NGA), en centímetros. col: 15' para Colombia y alrededores; glo: 2,5° para el resto del mundo.\nexport const col = ${JSON.stringify(col)};\nexport const glo = ${JSON.stringify(glo)};\n`);
console.log(Object.keys(w), 'col', col.nr, col.nc, col.d.length, 'glo', glo.nr, glo.nc, glo.d.length);
