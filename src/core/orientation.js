// Matemática de la brújula, sin nada del navegador (se prueba en Node).
// Marco terrestre: x = este, y = norte (magnético, el que entrega el sensor), z = arriba.
const D = Math.PI / 180, R = 180 / Math.PI;
const mod = (v) => ((v % 360) + 360) % 360;
export const delta = (a, b) => ((a - b + 540) % 360 + 360) % 360 - 180;

// Ejes del celular (x derecha, y arriba de la pantalla, z hacia el usuario) vistos desde el terreno,
// a partir de alfa, beta y gamma (rotación Z-X'-Y'' del estándar W3C).
export function axes(alpha, beta, gamma) {
  const a = alpha * D, b = beta * D, g = gamma * D, cA = Math.cos(a), sA = Math.sin(a), cB = Math.cos(b), sB = Math.sin(b), cG = Math.cos(g), sG = Math.sin(g);
  return {
    x: [cA * cG - sA * sB * sG, cG * sA + cA * sB * sG, -cB * sG],
    y: [-cB * sA, cA * cB, sB],
    z: [cG * sA * sB + cA * sG, sA * sG - cA * cG * sB, cB * cG],
  };
}
// Rumbo al que apunta el celular. Acostado o en la mano manda el borde superior de la pantalla (ladearlo no lo cambia);
// de pie, la cámara trasera. Entre 55° y 75° de inclinación se pasa de uno a otro sin saltos.
export function heading(ax, screenAngle = 0) {
  const s = screenAngle * D, c = Math.cos(s), n = Math.sin(s);
  const u = [0, 1, 2].map((i) => c * ax.y[i] + n * ax.x[i]), el = Math.asin(Math.max(-1, Math.min(1, u[2]))) * R;
  let w = Math.max(0, Math.min(1, (el - 55) / 20)); w = w * w * (3 - 2 * w);
  const lu = Math.hypot(u[0], u[1]) || 1, lz = Math.hypot(ax.z[0], ax.z[1]) || 1;
  const e = (1 - w) * u[0] / lu - w * ax.z[0] / lz, o = (1 - w) * u[1] / lu - w * ax.z[1] / lz;
  return { h: mod(Math.atan2(e, o) * R), upright: w > 0.5 };
}
// Inclinación respecto a la horizontal (0 = acostado, 90 = de pie).
export const tilt = (ax) => Math.acos(Math.max(-1, Math.min(1, Math.abs(ax.z[2])))) * R;
// Plano apoyado contra el respaldo del celular: buzamiento, dirección de buzamiento y rumbo (regla de la mano derecha).
export function plane(ax) {
  let [e, n, u] = ax.z; if (u < 0) { e = -e; n = -n; u = -u; }
  const dip = Math.acos(Math.min(1, u)) * R, dir = mod(Math.atan2(e, n) * R);
  return { dip, dir, strike: mod(dir - 90) };
}
// Línea paralela al borde largo del celular: inmersión y tendencia.
export function line(ax) {
  let [e, n, u] = ax.y; if (u > 0) { e = -e; n = -n; u = -u; }
  return { plunge: Math.asin(Math.min(1, -u)) * R, trend: mod(Math.atan2(e, n) * R) };
}
const Q8 = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'], Q16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
export const cardinal = (h, fine = false) => (fine ? Q16[Math.round(mod(h) / 22.5) % 16] : Q8[Math.round(mod(h) / 45) % 8]);
// Rumbo por cuadrantes: N 35° E
export function quadrant(h, dec = 0) { h = mod(h); const ns = h <= 90 || h >= 270 ? 'N' : 'S', eo = h < 180 ? 'E' : 'O', a = ns === 'N' ? (h <= 90 ? h : 360 - h) : Math.abs(180 - h), v = a.toFixed(dec); return +v === 0 ? ns : +v === 90 ? eo : `${ns} ${v.replace('.', ',')}° ${eo}`; }
// Notación de campo: rumbo por cuadrante norte / buzamiento con su sentido.
export function strikeDip(dir, dip) { const st = mod(dir - 90), n = st >= 90 && st < 270 ? mod(st + 180) : st; return { rumbo: quadrant(n), buz: `${Math.round(dip)}° ${cardinal(dir)}` }; }

// Filtro adaptativo (One Euro) sobre el ángulo: quieto = muy estable; girando = casi sin retraso.
export class HeadingFilter {
  constructor({ minCut = 0.3, beta = 0.07, dCut = 0.6 } = {}) { this.o = { minCut, beta, dCut }; this.reset(); }
  reset() { this.u = null; this.f = null; this.d = 0; this.t = 0; this.w = []; this.e = 0; this.n = 0; }
  push(deg, t) {
    if (this.f === null || t - this.t > 2000) { this.reset(); this.u = this.f = deg; this.t = t; this.w = [deg, deg, deg]; return mod(deg); }
    const dt = Math.max(0.001, (t - this.t) / 1000); this.t = t;
    this.w.push(this.w.at(-1) + delta(deg, this.w.at(-1))); if (this.w.length > 3) this.w.shift();
    const [a, b, c] = this.w, m = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)); // mediana: descarta picos sueltos
    const k = (fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
    this.d += k(this.o.dCut) * ((m - this.u) / dt - this.d); this.u = m;
    this.f += k(this.o.minCut + this.o.beta * Math.max(0, Math.abs(this.d) - 6)) * (m - this.f);
    // Dispersión en reposo: indicador de calidad.
    if (Math.abs(this.d) < 12) { const q = Math.min(1, dt / 1.5), e = Math.max(-25, Math.min(25, delta(deg, this.f))); this.e += q * (e * e - this.e); this.n += dt; } else if (Math.abs(this.d) > 30) { this.e = 0; this.n = 0; } // al girar se vuelve a medir
    return mod(this.f);
  }
  get noise() { return this.n > 0.8 ? Math.sqrt(this.e) : null; }
  get rate() { return this.d; }
}

// Posición del Sol (NOAA, error < 0,05°): sirve para comprobar la brújula sin otro instrumento.
export function sun(date, lat, lon) {
  const jd = date.getTime() / 86400000 + 2440587.5, T = (jd - 2451545) / 36525, L0 = mod(280.46646 + T * (36000.76983 + T * 0.0003032)), M = 357.52911 + T * (35999.05029 - 0.0001537 * T), e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * D) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * D) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * D) * 0.000289, om = 125.04 - 1934.136 * T, lam = L0 + C - 0.00569 - 0.00478 * Math.sin(om * D);
  const ep = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(om * D), dec = Math.asin(Math.sin(ep * D) * Math.sin(lam * D)), y = Math.tan(ep * D / 2) ** 2;
  const eq = 4 * R * (y * Math.sin(2 * L0 * D) - 2 * e * Math.sin(M * D) + 4 * e * y * Math.sin(M * D) * Math.cos(2 * L0 * D) - 0.5 * y * y * Math.sin(4 * L0 * D) - 1.25 * e * e * Math.sin(2 * M * D));
  const min = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60, H = (((min + eq + 4 * lon) / 4) - 180) * D, f = lat * D;
  const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(f) - Math.cos(dec) * Math.sin(f) * Math.cos(H));
  return { az: mod(az * R), alt: alt * R };
}
