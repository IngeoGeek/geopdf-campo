// Piezas de interfaz: elementos, hojas inferiores, avisos, menús y navegación con el botón «atrás» del celular.
import I from './icons.js';

export const $ = (s, r = document) => r.querySelector(s);
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k]; if (v === null || v === undefined) continue; if (k.startsWith('aria-')) { el.setAttribute(k, v); continue; } if (v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const s in v) el.style.setProperty(s, v[s]);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'open') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids); return el;
}
function add(el, kids) { for (const c of kids.flat(9)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(c)); }
export function icon(name, size) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); if (size) { s.style.width = s.style.height = size + 'px'; }
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', I[name] || ''); s.append(p); return s;
}
export const paths = I;
export const btn = (label, { ic, cls = '', ...p } = {}) => h('button', { type: 'button', class: 'btn ' + cls, ...p }, ic && icon(ic), label && h('span', null, label));
export const iconBtn = (ic, label, p = {}) => h('button', { type: 'button', class: 'ibtn ' + (p.cls || ''), 'aria-label': label, title: label, ...p, cls: null }, icon(ic));
export const vibrate = (ms) => { try { navigator.vibrate?.(ms); } catch { /* sin vibración */ } };

// ── Capas de navegación: cada pantalla u hoja abierta responde al botón «atrás».
const stack = [], waiters = [];
export function pushLayer(onclose) { const l = { onclose, open: true }; stack.push(l); history.pushState({ n: stack.length }, ''); return l; }
const back = () => new Promise((r) => { waiters.push(r); history.back(); setTimeout(() => { const i = waiters.indexOf(r); if (i >= 0) { waiters.splice(i, 1); drop(); r(); } }, 600); });
function drop() { const l = stack.pop(); if (l) { l.open = false; l.onclose?.(); } }
export async function closeLayer(l) { while (l.open && stack.includes(l)) await back(); }
addEventListener('popstate', () => { drop(); waiters.shift()?.(); });
export const depth = () => stack.length;

// ── Pantallas completas. Las que quedan debajo no reciben foco ni las lee el lector de pantalla.
const below = () => { const k = [...$('#app').children].filter((e) => !e.classList.contains('out')); k.forEach((e, i) => { e.inert = i < k.length - 1; }); };
export function screen(el, { onclose } = {}) {
  el.classList.add('screen'); const prev = document.activeElement; $('#app').append(el); below();
  const l = pushLayer(() => { el.classList.add('out'); below(); setTimeout(() => el.remove(), 170); onclose?.(); prev?.focus?.({ preventScroll: true }); });
  return { el, close: () => closeLayer(l) };
}
export const topbar = (title, { back: b, right = [], sub } = {}) => h('header', { class: 'topbar' }, b && iconBtn('back', 'Volver', { onclick: b }), h('div', { class: 'tt' }, h('h1', null, title), sub && h('p', null, sub)), h('div', { class: 'right' }, right));

// ── Hoja inferior
let tbox;
export function sheet({ title, body, actions, cls = '', onclose, modal = true, tall } = {}) {
  for (const t of [...(tbox?.children || [])]) if (Date.now() - t.t0 > 500 && !t.keep) t.remove(); // no tapan la hoja
  let done; const closed = new Promise((r) => { done = r; }); let result;
  const card = h('section', { class: 'card ' + cls + (tall ? ' tall' : ''), role: 'dialog', 'aria-modal': modal, 'aria-label': title || 'Opciones', tabindex: '-1' }, h('div', { class: 'grab', 'aria-hidden': 'true' }), title && h('header', null, h('h2', null, title), iconBtn('close', 'Cerrar', { onclick: () => close() })), h('div', { class: 'scroll' }, body), actions && h('footer', null, actions));
  const el = h('div', { class: 'sheet' }, h('div', { class: 'veil', onclick: () => close() }), card);
  document.body.append(el); const prev = document.activeElement; card.focus({ preventScroll: true });
  const l = pushLayer(() => { el.classList.add('out'); setTimeout(() => el.remove(), 200); onclose?.(result); done(result); prev?.focus?.({ preventScroll: true }); });
  const close = (v) => { if (v !== undefined && !(v instanceof Event)) result = v; return closeLayer(l); };
  // Arrastrar hacia abajo para cerrar
  const g = card.querySelector('.grab'), hd = card.querySelector('header'); let y0 = null, dy = 0, t0 = 0;
  for (const z of [g, hd]) z?.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; y0 = e.clientY; dy = 0; t0 = e.timeStamp; z.setPointerCapture(e.pointerId); card.style.transition = 'none'; });
  for (const z of [g, hd]) { z?.addEventListener('pointermove', (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); card.style.transform = `translateY(${dy}px)`; }); for (const n of ['pointerup', 'pointercancel']) z?.addEventListener(n, (e) => { if (y0 === null) return; const v = dy / Math.max(1, e.timeStamp - t0); y0 = null; card.style.transition = ''; if (dy > 110 || v > 0.6) close(); else card.style.transform = ''; }); }
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } if (e.key === 'Tab' && modal) { const f = [...card.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')].filter((q) => !q.disabled && q.offsetParent); if (!f.length) return; const a = f[0], z = f.at(-1); if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); } } });
  return { el, card, close, closed };
}
export async function ask({ title, text, ok = 'Aceptar', cancel = 'Cancelar', danger }) {
  const s = sheet({ title, body: h('p', { class: 'prose' }, text), actions: [btn(cancel, { cls: 'ghost', onclick: () => s.close(false) }), btn(ok, { cls: danger ? 'danger' : 'primary', onclick: () => s.close(true) })] });
  return (await s.closed) === true;
}
export async function menu(title, items) {
  const s = sheet({ title, body: h('div', { class: 'menu' }, items.filter(Boolean).map((i) => h('button', { type: 'button', class: 'mi' + (i.danger ? ' danger' : ''), disabled: i.off, onclick: () => s.close(i.id) }, icon(i.ic), h('span', { class: 'ml' }, h('b', null, i.label), i.sub && h('small', null, i.sub)), i.on !== undefined && h('i', { class: 'state' }, i.on ? 'Sí' : 'No')))) });
  return s.closed;
}

// ── Avisos
export function toast(msg, { kind = '', action, onaction, ms = 3600 } = {}) {
  tbox ||= document.body.appendChild(h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }));
  const t = h('div', { class: 'toast ' + kind }, h('span', null, msg), action && h('button', { type: 'button', onclick: () => { kill(); onaction?.(); } }, action));
  t.t0 = Date.now(); t.keep = !ms || action === 'Deshacer'; const kill = () => { t.classList.add('out'); setTimeout(() => t.remove(), 180); };
  while (tbox.children.length > 1) tbox.firstChild.remove();
  tbox.append(t); if (ms) setTimeout(kill, action ? Math.max(ms, 6000) : ms); return kill;
}
export const fail = (e, what = 'No se pudo completar') => { console.error(e); toast(`${what}. ${e?.message || e || ''}`.trim(), { kind: 'bad', ms: 6000 }); };

// ── Formularios
export const field = (label, control, hint) => h('label', { class: 'fld' }, h('span', null, label), control, hint && h('small', null, hint));
export function segmented(opts, value, onchange, label) {
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label || '' }); const paint = () => [...el.children].forEach((b) => { const on = b.dataset.v === String(value); b.setAttribute('aria-checked', on); b.classList.toggle('on', on); });
  for (const [v, t] of opts) el.append(h('button', { type: 'button', role: 'radio', 'data-v': v, onclick: () => { if (String(value) === String(v)) return; value = v; paint(); onchange(v); } }, t));
  paint(); el.set = (v) => { value = v; paint(); }; return el;
}
export function toggle(label, value, onchange, sub) {
  const b = h('button', { type: 'button', class: 'tgl', role: 'switch', 'aria-checked': !!value, onclick: () => { value = !value; b.setAttribute('aria-checked', value); onchange(value); } }, h('span', null, h('b', null, label), sub && h('small', null, sub)), h('i', { 'aria-hidden': 'true' })); return b;
}
export function pickFiles({ accept = '', multiple = false, capture } = {}) {
  return new Promise((r) => { const i = h('input', { type: 'file', accept, multiple, capture, class: 'offscreen', 'aria-hidden': 'true', tabindex: '-1' }); i.addEventListener('change', () => { r([...i.files]); i.remove(); }); i.addEventListener('cancel', () => { r([]); i.remove(); }); document.body.append(i); i.click(); });
}
export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); } catch { const a = h('textarea', { class: 'offscreen' }); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast('Copiado: ' + (t.length > 60 ? t.slice(0, 57) + '…' : t));
}
export const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
export function bus() { const f = new Set(); return { on: (g) => { f.add(g); return () => f.delete(g); }, emit: (...a) => { for (const g of [...f]) g(...a); } }; }
