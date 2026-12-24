// Compara la brújula anterior con la nueva sobre la misma señal simulada (60 lecturas por segundo con ruido y picos).
import { axes, heading, HeadingFilter, delta } from '../src/core/orientation.js'; import { pose } from '../tests/orientation.test.mjs';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const DECL = -9.54;
class Old { constructor() { this.s = null; this.t = 0; this.out = null; } push(a, t) { if (t - this.t < 80 && this.s !== null) return this.out; this.t = t; const r = ((360 - a) % 360) * Math.PI / 180, s = Math.sin(r), c = Math.cos(r); if (this.s === null) { this.s = s; this.c = c; } else { this.s += (s - this.s) * 0.10; this.c += (c - this.c) * 0.10; } const m = (Math.atan2(this.s, this.c) * 180 / Math.PI + 360) % 360; if (this.out === null || Math.abs(delta(m, this.out)) >= 2.5) this.out = m; return this.out; } }
function run(truth, up, roll, secs, from = 0) {
  const o = new Old(), f = new HeadingFilter(); let ar = 0; const eo = [], en = []; let so = null, sn = null;
  for (let i = 0; i < secs * 60; i++) { const t = i * 1000 / 60, h = truth(t / 1000); ar = 0.7 * ar + gauss() * 1.4; const mag = h - DECL + ar + (rnd() < 0.004 ? 35 * gauss() : 0); const p = pose(mag, up + gauss() * 0.8, roll + gauss() * 0.8); const a = o.push(p[0], t), b = f.push(heading(axes(...p)).h, t) + DECL;
    if (t / 1000 >= from) { eo.push(delta(a, h)); en.push(delta(b, h)); } }
  return [eo, en];
}
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length, sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };
const settle = (e, t0) => { for (let i = e.length - 1; i >= 0; i--) if (Math.abs(e[i]) > 6) return Math.max(0, (i + 1) / 60 - t0); return 0; };
const row = (n, a, b, u) => console.log(n.padEnd(58), 'antes', a.toFixed(1).padStart(6) + u, ' ahora', b.toFixed(1).padStart(6) + u);
{ const [a, b] = run(() => 70, 0, 0, 30, 3); row('Acostado y quieto: error medio', mean(a), mean(b), '°'); row('Acostado y quieto: temblor (desv. estándar)', sd(a), sd(b), '°'); }
{ const [a, b] = run(() => 70, 50, 15, 30, 3); row('En la mano (50° levantado, 15° ladeado): error medio', mean(a), mean(b), '°'); }
{ const [a, b] = run(() => 70, 88, 0, 30, 3); row('De pie, mirando con la cámara: error medio', mean(a), mean(b), '°'); row('De pie, mirando con la cámara: temblor', sd(a), sd(b), '°'); row('De pie: desvío máximo', Math.max(...a.map(Math.abs)), Math.max(...b.map(Math.abs)), '°'); }
{ const tr = (t) => (t < 2 ? 0 : t < 3 ? 90 * (t - 2) : 90); const [a0, b0] = run(tr, 0, 0, 12); const a = a0.map((v) => v - (-DECL)), b = b0; row('Giro de 90° en 1 s: segundos hasta quedar a menos de 6°', settle(a, 3), settle(b, 3), ' s'); }
