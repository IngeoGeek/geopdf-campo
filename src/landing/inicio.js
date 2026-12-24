// Portada: instalar la app y mostrar la cinta de rumbo (en vivo si el celular tiene brújula).
import { tape } from '../app/tape.js';
import { axes, heading, HeadingFilter } from '../core/orientation.js';
const $ = (s) => document.querySelector(s), ua = navigator.userAgent, os = /android/i.test(ua) ? 'android' : /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : 'pc';
// Con la app instalada, el enlace abre directamente la app.
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true) location.replace('app/');
let ev = null; const B = $('#instalar'), N = $('#nota'); $(`[data-os=${os}]`).classList.add('first'); if (os === 'pc') B.textContent = 'Instalar en este equipo';
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ev = e; });
addEventListener('appinstalled', () => { ev = null; B.textContent = 'Abrir la app'; B.onclick = () => { location.href = 'app/'; }; N.textContent = 'Instalada. Búscala entre tus aplicaciones y ábrela una vez con internet.'; });
B.onclick = async () => { if (!ev) { $('#pasos').scrollIntoView(); return; } ev.prompt(); const r = await ev.userChoice; if (r.outcome === 'accepted') { ev = null; B.textContent = 'Instalando…'; } };
navigator.serviceWorker?.register('sw.js').catch(() => {});

// Cinta de rumbo
const cv = $('.tape canvas'), out = $('.tape output'), F = new HeadingFilter(); let live = false, raf = 0, h = 0;
const paint = () => { raf = 0; tape(cv, { h }); out.textContent = String(Math.round(h) % 360).padStart(3, '0') + '°'; }, ask = () => { raf ||= requestAnimationFrame(paint); };
const roll = () => { if (!live) { h = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (scrollY * 0.09) % 360; ask(); } };
addEventListener('scroll', roll, { passive: true }); addEventListener('resize', ask); document.fonts?.ready.then(ask); roll();
addEventListener('deviceorientationabsolute', (e) => { if (e.alpha === null || e.alpha === undefined) return; if (!live) { live = true; $('#vivo').hidden = false; } h = F.push(heading(axes(e.alpha, e.beta || 0, e.gamma || 0), screen.orientation?.angle ?? 0).h, e.timeStamp); ask(); });
