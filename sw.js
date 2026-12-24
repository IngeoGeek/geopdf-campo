// Guarda la app completa en el celular. Cada archivo lleva su huella: en una actualización solo se baja lo que cambió,
// y si el servidor todavía entrega un archivo viejo, la versión nueva no se instala a medias.
const V = '3.2.1-c45e2f6c', C = 'geopdf-campo-' + V, F = [["app/app.css","e5b47ae86051"],["app/app.js","cd645775774f"],["app/contornos.svg","ac80c3fb2815"],["app/ejemplo.pdf","a171017d4daf"],["app/epsg.json","4fe523f68947"],["app/index.html","068c3e001628"],["app/licencias.txt","ebbc108260e6"],["app/m-37T2OAVU.js","3f729e2a138a"],["app/m-6J4KBXS6.js","8017049c4de8"],["app/m-6MZ5XB5R.js","3ea5ab6c1698"],["app/m-6VAHCVCB.js","1533c0d2925d"],["app/m-7GYMGA6I.js","bc595ad64c8a"],["app/m-E6LQ6KRG.js","65320cd6c6f9"],["app/m-FNZOGPD5.js","2259f397d5ee"],["app/m-GM6DNFOQ.js","ea7716252419"],["app/m-HSO4XCVZ.js","c65c62362a83"],["app/m-HVTPWXEX.js","78bc131eecf0"],["app/m-JTQ6HDDO.js","c57114f1489b"],["app/m-NSN6ZGVQ.js","64be2415cd76"],["app/m-TPAS5Y5W.js","9a1aaf4c5b51"],["app/m-TXKWCAFG.js","01ee42dd82ca"],["app/m-VSWHI3JO.js","b3ba13a4c575"],["app/m-WCS3UWTC.js","2f17d285e80b"],["app/pdfjs/iccs/CGATS001Compat-v2-micro.icc","73e1ba37d2ba"],["app/pdfjs/pdf.min.mjs","522ad2c83bc8"],["app/pdfjs/pdf.renderer.min.mjs","6b44d83e7eec"],["app/pdfjs/pdf.worker.min.mjs","b4c8353ded0d"],["app/pdfjs/standard_fonts/FoxitDingbats.pfb","845c752392b6"],["app/pdfjs/standard_fonts/FoxitFixed.pfb","b6c8fe53f134"],["app/pdfjs/standard_fonts/FoxitFixedBold.pfb","f1b715970297"],["app/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb","8a000945843b"],["app/pdfjs/standard_fonts/FoxitFixedItalic.pfb","5007faf8320f"],["app/pdfjs/standard_fonts/FoxitSerif.pfb","4f57d2b9d884"],["app/pdfjs/standard_fonts/FoxitSerifBold.pfb","0bdf4b04e964"],["app/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb","a406cac82583"],["app/pdfjs/standard_fonts/FoxitSerifItalic.pfb","610ae0687198"],["app/pdfjs/standard_fonts/FoxitSymbol.pfb","47967d055530"],["app/pdfjs/standard_fonts/LiberationSans-Bold.ttf","361c61b82d57"],["app/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf","a224075ac174"],["app/pdfjs/standard_fonts/LiberationSans-Italic.ttf","832b4406dbef"],["app/pdfjs/standard_fonts/LiberationSans-Regular.ttf","f8ace1f892b2"],["app/pdfjs/wasm/jbig2.wasm","466f45c2a61a"],["app/pdfjs/wasm/openjpeg.wasm","7ea4b2b04613"],["app/pdfjs/wasm/qcms_bg.wasm","663d86126d5f"],["fonts/b612-400.woff2","a96e47feaec4"],["fonts/b612-700.woff2","95f39db17458"],["icons/apple-touch-icon.png","ceaad97134f8"],["icons/icon-192.png","60bffa750d64"],["icons/icon-512.png","a19ce79f9ed1"],["icons/icon.svg","b1e26178d423"],["icons/maskable-192.png","df58b1b677af"],["icons/maskable-512.png","476460d7dcb9"],["index.html","df5fa59c9cc2"],["inicio.css","f31a3d3aec6f"],["inicio.js","77744db12d15"],["manifest.webmanifest","17ed88263890"]];
const huella = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 6).map((x) => x.toString(16).padStart(2, '0')).join('');
const scope = self.registration.scope, abs = (u) => new URL(u, scope).href;
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(C), old = (await caches.keys()).filter((k) => k.startsWith('geopdf-campo-') && k !== C);
  const get = async ([u, rev]) => {
    const url = abs(u); for (const k of old) { const r = await (await caches.open(k)).match(url); if (r && r.headers.get('x-huella') === rev) return c.put(url, r); }
    for (const q of ['', '?v=' + rev, '?v=' + Date.now()]) {
      const r = await fetch(new Request(url + q, { cache: 'reload' })); if (!r.ok) throw new Error(u + ' ' + r.status); const b = await r.arrayBuffer(); if (await huella(b) !== rev) continue;
      const h = new Headers(r.headers); h.set('x-huella', rev); h.delete('content-encoding'); h.delete('content-length'); return c.put(url, new Response(b, { status: 200, headers: h }));
    }
    throw new Error('El servidor entrega otra versión de ' + u);
  };
  const q = F.slice(), run = async () => { while (q.length) await get(q.shift()); }; await Promise.all([run(), run(), run(), run()]);
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('geopdf-campo-') && k !== C) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', (e) => { if (e.data === 'ya') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url); if (!r.url.startsWith(scope)) return;
  if (r.method === 'POST' && u.pathname.endsWith('/recibir')) { e.respondWith((async () => { try { const d = await r.formData(), c = await caches.open('recibidos'); let i = 0; for (const f of d.getAll('archivo')) if (f && f.name) await c.put(abs('recibido/' + Date.now() + '-' + i++), new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-nombre': encodeURIComponent(f.name) } })); } catch (x) { console.error(x); } return Response.redirect(abs('app/?recibido=1'), 303); })()); return; }
  if (r.method !== 'GET') return;
  e.respondWith((async () => {
    const c = await caches.open(C); let k = u.origin + u.pathname; if (r.mode === 'navigate') { if (k.endsWith('/')) k += 'index.html'; else if (k === abs('app')) k = abs('app/index.html'); }
    const m = await c.match(k); // La portada se pide primero a la red (si responde en 3 s); la app sale siempre del celular.
    if (m && [abs('index.html'), abs('inicio.css'), abs('inicio.js')].includes(k)) { try { const n = await fetch(r, { signal: AbortSignal.timeout(3000) }); if (n.ok) return n; } catch { /* sin señal */ } return m; }
    if (m) return m; try { return await fetch(r); } catch (x) { if (r.mode === 'navigate') return (await c.match(abs('app/index.html'))) || Response.error(); throw x; }
  })());
});
