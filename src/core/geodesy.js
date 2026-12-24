// Distancias, azimutes y áreas sobre el elipsoide WGS 84 (no sobre la cuadrícula del plano).
import { proj4, LL } from './crs.js';
const D = Math.PI / 180, a = 6378137, f = 1 / 298.257223563, b = a * (1 - f);

// Vincenty inverso: {d: metros, az: azimut verdadero de salida, az2}
export function inverse(lon1, lat1, lon2, lat2) {
  if (lon1 === lon2 && lat1 === lat2) return { d: 0, az: 0, az2: 0 };
  const L = (((lon2 - lon1 + 540) % 360) - 180) * D, U1 = Math.atan((1 - f) * Math.tan(lat1 * D)), U2 = Math.atan((1 - f) * Math.tan(lat2 * D));
  const s1 = Math.sin(U1), c1 = Math.cos(U1), s2 = Math.sin(U2), c2 = Math.cos(U2); let l = L, i = 0, sl, cl, ss, cs, sg, sa, c2a, cm, C, p;
  do { sl = Math.sin(l); cl = Math.cos(l); ss = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl); if (!ss) return { d: 0, az: 0, az2: 0 }; cs = s1 * s2 + c1 * c2 * cl; sg = Math.atan2(ss, cs); sa = c1 * c2 * sl / ss; c2a = 1 - sa * sa; cm = c2a ? cs - 2 * s1 * s2 / c2a : 0; C = f / 16 * c2a * (4 + f * (4 - 3 * c2a)); p = l; l = L + (1 - C) * f * sa * (sg + C * ss * (cm + C * cs * (-1 + 2 * cm * cm))); } while (Math.abs(l - p) > 1e-12 && ++i < 200);
  const az = Math.atan2(c2 * sl, c1 * s2 - s1 * c2 * cl) / D, az2 = Math.atan2(c1 * sl, -s1 * c2 + c1 * s2 * cl) / D;
  if (i >= 200) { const h = Math.sin((lat2 - lat1) * D / 2) ** 2 + Math.cos(lat1 * D) * Math.cos(lat2 * D) * Math.sin(L / 2) ** 2; return { d: 2 * 6371008.8 * Math.asin(Math.sqrt(h)), az: (az + 360) % 360, az2: (az2 + 360) % 360 }; }
  const u2 = c2a * (a * a - b * b) / (b * b), A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const ds = B * ss * (cm + B / 4 * (cs * (-1 + 2 * cm * cm) - B / 6 * cm * (-3 + 4 * ss * ss) * (-3 + 4 * cm * cm)));
  return { d: b * A * (sg - ds), az: (az + 360) % 360, az2: (az2 + 360) % 360 };
}
// Vincenty directo → [lon, lat]
export function direct(lon, lat, az, d) {
  const al = az * D, s = Math.sin(al), c = Math.cos(al), t = (1 - f) * Math.tan(lat * D), c1 = 1 / Math.sqrt(1 + t * t), s1 = t * c1, g1 = Math.atan2(t, c), sa = c1 * s, c2a = 1 - sa * sa, u2 = c2a * (a * a - b * b) / (b * b);
  const A = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2))), B = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2))); let g = d / (b * A), p, cm, ss, cs, i = 0;
  do { cm = Math.cos(2 * g1 + g); ss = Math.sin(g); cs = Math.cos(g); p = g; g = d / (b * A) + B * ss * (cm + B / 4 * (cs * (-1 + 2 * cm * cm) - B / 6 * cm * (-3 + 4 * ss * ss) * (-3 + 4 * cm * cm))); } while (Math.abs(g - p) > 1e-12 && ++i < 100);
  const q = s1 * ss - c1 * cs * c, la = Math.atan2(s1 * cs + c1 * ss * c, (1 - f) * Math.hypot(sa, q)), lm = Math.atan2(ss * s, c1 * cs - s1 * ss * c), C = f / 16 * c2a * (4 + f * (4 - 3 * c2a));
  return [lon + (lm - (1 - C) * f * sa * (g + C * ss * (cm + C * cs * (-1 + 2 * cm * cm)))) / D, la / D];
}
export const dist = (p, q) => inverse(p[0], p[1], q[0], q[1]).d;
export function length(pts, closed = false) { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); if (closed && pts.length > 2) s += dist(pts.at(-1), pts[0]); return s; }
// Área elipsoidal con proyección equivalente centrada en el polígono.
export function areaOf(pts) {
  if (pts.length < 3) return 0;
  const lo = pts.reduce((s, p) => s + p[0], 0) / pts.length, la = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const c = proj4(LL, `+proj=laea +lat_0=${la} +lon_0=${lo} +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs`), q = pts.map((p) => c.forward([p[0], p[1]])); let s = 0;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) s += q[j][0] * q[i][1] - q[i][0] * q[j][1];
  return Math.abs(s / 2);
}
export const wrap = (d) => ((d % 360) + 360) % 360;
export const diff = (x, y) => ((x - y + 540) % 360 + 360) % 360 - 180; // x − y en (−180, 180]
