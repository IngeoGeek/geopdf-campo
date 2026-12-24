// Altura del geoide EGM96: el GPS del celular da altura elipsoidal; restándola se obtiene la altura sobre el nivel del mar.
import { col, glo } from './geoid-data.js';
const dec = (g) => { if (!g.v) { const s = atob(g.d), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); g.v = new Int16Array(u.buffer); } return g.v; };
function sample(g, lat, lon) {
  const v = dec(g), y = (lat - g.lat0) / g.st, x = (lon - g.lon0) / g.st;
  if (!(y >= 0 && x >= 0 && y <= g.nr - 1 && x <= g.nc - 1)) return null;
  const r = Math.min(g.nr - 2, Math.floor(y)), c = Math.min(g.nc - 2, Math.floor(x)), fy = y - r, fx = x - c, k = r * g.nc + c;
  return ((v[k] * (1 - fx) + v[k + 1] * fx) * (1 - fy) + (v[k + g.nc] * (1 - fx) + v[k + g.nc + 1] * fx) * fy) / 100;
}
export const undulation = (lat, lon) => sample(col, lat, lon) ?? sample(glo, lat, lon) ?? 0;
export const isDetailed = (lat, lon) => sample(col, lat, lon) !== null;
