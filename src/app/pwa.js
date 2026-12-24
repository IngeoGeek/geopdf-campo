// Instalación, funcionamiento sin internet y actualizaciones.
import { bus, toast, sheet, h } from './ui.js';
let ev = null, reg = null, asked = false;
export const installer = { ...bus(), standalone: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  async go() {
    if (ev) { ev.prompt(); const r = await ev.userChoice; if (r.outcome === 'accepted') ev = null; installer.emit(); return; }
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent); sheet({ title: 'Instalar GeoPDF Campo', body: h('div', { class: 'prose' }, ios ? h('ol', null, h('li', null, 'Abre esta página en Safari.'), h('li', null, 'Toca Compartir.'), h('li', null, 'Escoge «Agregar a inicio».')) : h('ol', null, h('li', null, 'Abre esta página en Chrome. Si la abriste desde WhatsApp, toca los tres puntos y «Abrir en Chrome».'), h('li', null, 'Toca los tres puntos de Chrome.'), h('li', null, 'Escoge «Instalar app» o «Agregar a pantalla principal».'))) });
  },
  async check(loud) { if (!reg) { if (loud) toast('Las actualizaciones llegan solas al abrir la app con internet'); return; } try { await reg.update(); if (loud && !reg.installing && !reg.waiting) toast('Ya tienes la última versión'); } catch { if (loud) toast('Sin internet: inténtalo cuando tengas señal'); } } };
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ev = e; installer.emit(); }); addEventListener('appinstalled', () => { ev = null; installer.emit(); });
export async function initPwa() {
  if (!('serviceWorker' in navigator) || window.Capacitor?.isNativePlatform?.()) return; try {
    reg = await navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { scope: new URL('../', import.meta.url).pathname }); const had = !!navigator.serviceWorker.controller;
    const offer = () => { if (!reg.waiting || asked) return; asked = true; toast('Hay una versión nueva', { action: 'Actualizar', ms: 0, onaction: () => reg.waiting?.postMessage('ya') }); };
    if (reg.waiting && had) offer(); reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && had) offer(); }); });
    // Aviso de una sola vez, aunque la descarga haya empezado en la portada.
    navigator.serviceWorker.ready.then(() => { try { if (localStorage.getItem('sin-internet')) return; localStorage.setItem('sin-internet', '1'); } catch { return; } toast('Lista para usar sin internet', { kind: 'good', ms: 5000 }); });
    let done = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !done) { done = true; location.reload(); } }); setInterval(() => navigator.onLine && reg.update().catch(() => {}), 3600000);
  } catch (e) { console.warn('sin service worker', e); }
}
// Archivos recibidos con «Compartir → GeoPDF Campo»
export async function received() { if (!new URLSearchParams(location.search).has('recibido')) return []; history.replaceState(null, '', location.pathname); try { const c = await caches.open('recibidos'), out = []; for (const k of await c.keys()) { const r = await c.match(k), n = decodeURIComponent(r.headers.get('x-nombre') || 'plano.pdf'); out.push(new File([await r.blob()], n, { type: r.headers.get('content-type') || '' })); await c.delete(k); } return out; } catch { return []; } }
