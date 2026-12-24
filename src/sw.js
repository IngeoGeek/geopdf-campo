// Guarda la app completa en el celular. Cada archivo lleva su huella: en una actualización solo se baja lo que cambió.
const V = '__VER__', C = 'geopdf-campo-' + V, F = __FILES__;
const scope = self.registration.scope, abs = (u) => new URL(u, scope).href;
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const c = await caches.open(C), old = (await caches.keys()).filter((k) => k.startsWith('geopdf-campo-') && k !== C);
  const get = async ([u, rev]) => {
    const url = abs(u); for (const k of old) { const r = await (await caches.open(k)).match(url); if (r && r.headers.get('x-huella') === rev) return c.put(url, r); }
    const r = await fetch(new Request(url, { cache: 'reload' })); if (!r.ok) throw new Error(u + ' ' + r.status); const h = new Headers(r.headers); h.set('x-huella', rev); h.delete('content-encoding'); h.delete('content-length'); return c.put(url, new Response(await r.blob(), { status: 200, headers: h }));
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
