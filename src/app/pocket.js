// Modo bolsillo: pantalla negra y toques bloqueados mientras se graba un recorrido.
// En el navegador el GPS se detiene al apagar la pantalla; así queda encendida, casi sin gastar, y se puede guardar el celular.
import { h, pushLayer, closeLayer, vibrate } from './ui.js';
import { keepAwake, gps } from './sensors.js';
import { rec, elapsed } from './track.js';
import * as fm from './fmt.js';

let open = false;
export function pocket() {
  if (open) return; open = true; let free = false, hold = 0, l;
  const t = h('b'), d = h('span'), box = h('div', { class: 'pk' }, t, d), bar = h('i'), tip = h('p', null, 'Mantén el dedo en la pantalla para salir', h('span', { class: 'pb1' }, bar));
  const el = h('div', { class: 'pocket', role: 'dialog', 'aria-label': 'Modo bolsillo', tabindex: '0' }, box, tip);
  const paint = () => { const s = gps.state === 'ok' ? `±${Math.max(1, Math.round(gps.pos.acc))} m` : 'sin señal'; t.textContent = fm.time(elapsed()); d.textContent = `${fm.dist(rec.t?.dist || 0)}, ${rec.paused ? 'en pausa' : s}`; const m = Math.floor(Date.now() / 45000); box.style.transform = `translate(${[0, 12, -10, 6, -14][m % 5]}px, ${[0, -40, 30, 64, -18][m % 5]}px)`; };
  const out = () => { free = true; vibrate(30); closeLayer(l); }, down = (e) => { e.preventDefault(); clearTimeout(hold); el.classList.add('hold'); hold = setTimeout(out, 1200); }, up = () => { clearTimeout(hold); el.classList.remove('hold'); };
  el.addEventListener('pointerdown', down); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, up); el.addEventListener('contextmenu', (e) => e.preventDefault()); el.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Enter') out(); });
  // Un «atrás» accidental dentro del bolsillo no saca de aquí.
  const onclose = () => { if (!free && rec.live) { setTimeout(() => { l = pushLayer(onclose); }); return; } open = false; off(); clearInterval(tm); el.remove(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  document.body.append(el); el.focus({ preventScroll: true }); l = pushLayer(onclose); const off = rec.on(() => { if (!rec.live && !free) out(); paint(); }), tm = setInterval(paint, 1000); paint(); keepAwake(true); document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}
