// Declinación magnética sin internet: armónicos esféricos del WMM2025.
import W from './wmm.js';

const N = 12, D = Math.PI / 180;
const ix = (n, m) => n * (n + 1) / 2 + m;
export const decimalYear = (d = new Date()) => { const y = d.getUTCFullYear(), a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1); return y + (d - a) / (b - a); };
export const modelValid = (year = decimalYear()) => year >= 2024.86 && year < 2030;

export function field(lat, lon, altKm = 0, year = decimalYear()) {
  const dt = year - W.epoch, a = 6378.137, b = 6356.752314245, re = 6371.2;
  const f = Math.max(-89.999, Math.min(89.999, lat)) * D, l = lon * D;
  const e2 = 1 - (b * b) / (a * a), rn = a / Math.sqrt(1 - e2 * Math.sin(f) ** 2);
  const p = (rn + altKm) * Math.cos(f), z = (rn * (1 - e2) + altKm) * Math.sin(f);
  const r = Math.hypot(p, z), fs = Math.asin(z / r), ct = Math.sin(fs), st = Math.cos(fs);
  const P = new Float64Array(ix(N, N) + 1), Q = new Float64Array(ix(N, N) + 1);
  P[0] = 1; P[1] = ct; Q[1] = -st; P[2] = st; Q[2] = ct;
  for (let n = 2; n <= N; n++) for (let m = 0; m <= n; m++) {
    if (n === m) { const k = Math.sqrt(1 - 1 / (2 * n)); P[ix(n, n)] = k * st * P[ix(n - 1, n - 1)]; Q[ix(n, n)] = k * (st * Q[ix(n - 1, n - 1)] + ct * P[ix(n - 1, n - 1)]); continue; }
    const c1 = 2 * n - 1, c2 = Math.sqrt((n - 1) ** 2 - m * m), c3 = Math.sqrt(n * n - m * m), q = m <= n - 2 ? ix(n - 2, m) : -1;
    P[ix(n, m)] = (c1 * ct * P[ix(n - 1, m)] - (q < 0 ? 0 : c2 * P[q])) / c3;
    Q[ix(n, m)] = (c1 * (ct * Q[ix(n - 1, m)] - st * P[ix(n - 1, m)]) - (q < 0 ? 0 : c2 * Q[q])) / c3;
  }
  let br = 0, bt = 0, bp = 0;
  for (let n = 1; n <= N; n++) {
    const q = Math.pow(re / r, n + 2); let s1 = 0, s2 = 0, s3 = 0;
    for (let m = 0; m <= n; m++) {
      const i = ix(n, m), g = W.g[i] + dt * W.dg[i], h = W.h[i] + dt * W.dh[i], cm = Math.cos(m * l), sm = Math.sin(m * l);
      s1 += (g * cm + h * sm) * P[i]; s2 += (g * cm + h * sm) * Q[i]; s3 += m * (h * cm - g * sm) * P[i];
    }
    br += q * (n + 1) * s1; bt -= q * s2; bp -= q * s3;
  }
  bp /= st;
  const psi = fs - f, xs = -bt, zs = -br;
  const X = xs * Math.cos(psi) - zs * Math.sin(psi), Z = xs * Math.sin(psi) + zs * Math.cos(psi), Y = bp;
  const H = Math.hypot(X, Y);
  return { X, Y, Z, H, F: Math.hypot(H, Z), decl: Math.atan2(Y, X) / D, incl: Math.atan2(Z, H) / D };
}
export const declination = (lat, lon, date) => field(lat, lon, 0, decimalYear(date)).decl;
