// Pantalla del plano: posición, brújula, marcar, medir, grabar, ir a un destino y capas.
import * as db from './db.js';
import { $, h, icon, btn, iconBtn, screen, sheet, menu, ask, toast, fail, segmented, vibrate, copyText, field } from './ui.js';
import { S, save, putFeat, delFeats, putMap, changed, crs, nextName, mapName } from './state.js';
import { gps, compass, decl, average, refAz, keepAwake } from './sensors.js';
import { PdfSource, ImageSource, Tiles } from './source.js';
import { View } from './view.js';
import * as G from './draw.js';
import * as T from './track.js';
import * as fm from './fmt.js';
import { Frame } from '../core/georef.js';
import * as C from '../core/crs.js';
import { inverse, length, areaOf, diff } from '../core/geodesy.js';
import { openPoint, addPhoto } from './point.js';
import { layersSheet } from './layers.js';
import { mapInfo } from './mapinfo.js';
import { coordSheet, askCoord } from './converter.js';
import { openCompass, sensorHelp } from './compass.js';
import { openRecords } from './records.js';
import { shareFiles } from './files.js';
import { native } from './native.js';
import { pocket } from './pocket.js';

export let cur = null;
const hash = (a) => { if (!a?.length) return ''; let x = 5381; for (const c of a.slice().sort().join(',')) x = ((x * 33) ^ c.charCodeAt(0)) >>> 0; return x.toString(36); };

export async function openMap(id, opt = {}) {
  const m = S.maps.find((q) => q.id === id), f = await db.get('files', id); if (!m || !f) { toast('Ese plano ya no está guardado en el celular', { kind: 'bad' }); return null; }
  if (cur) await cur.scr.close(); m.opened = Date.now(); await putMap(m); return new MapScreen(m, f.blob, opt);
}

export class MapScreen {
  constructor(m, blob, opt) {
    cur = this; this.m = m; this.blob = blob; this.F = m.frames[m.active || 0] ? new Frame(m.frames[m.active || 0]) : null; S.map = m; S.frame = this.F; this.mode = 'free'; this.tool = null; this.P = null; this.cache = new Map(); this.off = []; this.sel = null;
    this.ui(); this.V = new View(this.cv); this.mountTiles(); this.bind(); this.restore(opt);
    this.off.push(gps.on(() => this.onGps()), compass.on(() => this.onCompass()), changed.on((k) => { if (k === 'feats' || k === 'layers') this.index(); if (k === 'set' || k === 'theme') this.tapeT = 0; this.read(); this.V.draw(); }), T.rec.on(() => { this.panels(); this.V.draw(); }));
    if (!gps.pos && this.F) { const c = this.F.center(), g = this.F.ll(c[0], c[1]); if (g) decl.for(g[1], g[0]); } // declinación de la zona del plano mientras engancha el GPS
    this.index(); this.onGps(); this.panels(); this.read(); this.tapeMsg(); gps.start(); compass.start(false); if (S.set.wake) keepAwake(true);
  }
  ui() {
    this.cv = h('canvas', { class: 'cv', tabindex: '0', 'aria-label': 'Plano. Arrastra para mover, pellizca para acercar.' });
    this.tp = h('canvas', { class: 'tapecv', 'aria-hidden': 'true' }); this.hd = h('output', { class: 'hd', 'aria-live': 'off' }); this.tmsg = h('span', { class: 'tmsg' });
    this.tapeBtn = h('button', { type: 'button', class: 'tapebox', 'aria-label': 'Abrir la brújula', onclick: () => this.tapTape() }, this.tp, this.hd, this.tmsg);
    this.title = h('h1', null, this.m.name); this.sub = h('p');
    this.chip = h('button', { type: 'button', class: 'chip', hidden: true, onclick: () => this.chipTap() });
    this.top = h('div', { class: 'top' }, h('header', { class: 'topbar' }, iconBtn('back', 'Volver a tus planos', { onclick: () => this.scr.close() }), h('button', { type: 'button', class: 'tt', onclick: () => mapInfo(this) }, this.title, this.sub), iconBtn('more', 'Más opciones', { onclick: () => this.more() })), this.tapeBtn, this.chip);
    this.nb = iconBtn('needle', 'Girar el plano al norte', { cls: 'north', onclick: () => this.northUp() }); this.nb.firstChild.innerHTML = '<path class="n" d="M12 1.5L16 12H8z"/><path class="s" d="M12 22.5L16 12H8z"/>'; this.lb = iconBtn('locate', 'Ir a mi posición', { cls: 'loc', onclick: () => this.locate() });
    this.side = h('div', { class: 'side' }, iconBtn('layers', 'Capas', { onclick: () => layersSheet(this) }), this.nb, iconBtn('plus', 'Acercar', { onclick: () => this.V.zoom(1.7, this.V.ox, this.V.oy, 200) }), iconBtn('minus', 'Alejar', { onclick: () => this.V.zoom(1 / 1.7, this.V.ox, this.V.oy, 200) }), this.lb);
    this.pn = h('div', { class: 'panels' });
    this.rdA = h('span', { class: 'ra' }); this.rdB = h('span', { class: 'rb' }); this.rd = h('button', { type: 'button', class: 'read', 'aria-label': 'Ver y copiar coordenadas', onclick: () => { const p = this.here(); if (p) coordSheet(p, this); } }, this.rdA, this.rdB);
    const t = (ic, label, fn) => h('button', { type: 'button', class: 'tool', onclick: fn }, icon(ic), h('span', null, label));
    this.tools = h('nav', { class: 'tools', 'aria-label': 'Herramientas' }, t('pinplus', 'Marcar', () => this.mark()), t('ruler', 'Medir', () => this.measure()), (this.recBtn = t('track', 'Recorrido', () => this.track())), t('nav', 'Ir a', () => this.goto()), t('list', 'Registro', () => openRecords({ map: this })));
    this.bottom = h('div', { class: 'bottom' }, this.pn, this.rd, this.tools);
    this.scr = screen(h('main', { class: 'mapscr' }, this.cv, this.top, this.side, this.bottom), { onclose: () => this.destroy() });
    this.ro = new ResizeObserver(() => this.lay0()); this.ro.observe(this.top); this.ro.observe(this.bottom);
    this.setSub();
  }
  // Lo que tapan las barras: se descuenta del encuadre y sube los botones y avisos.
  lay0() { const E = this.scr?.el, H = E?.offsetHeight || innerHeight, col = this.bottom.offsetWidth < (E?.offsetWidth || innerWidth) - 20, t = this.top.offsetHeight, b = col ? 0 : this.bottom.offsetHeight, r = col ? this.bottom.offsetWidth : 0; document.documentElement.style.setProperty('--bh', b + 'px'); this.side.classList.toggle('slim', H - t - b < 330); this.V?.setPad({ t, b, r }); }
  setSub() { const f = this.F; this.sub.textContent = f ? `${f.crs.code ? C.shortName(f.crs.code) : f.crs.name}, ${fm.res(this.m, f)}` : 'Sin georreferencia: toca para agregarla'; this.title.textContent = this.m.name; }
  mountTiles() {
    const m = this.m; this.V.tiles?.close(); this.src = m.type === 'image' ? new ImageSource(this.blob) : new PdfSource(this.blob, m.page || 0, m.hidden || [], m.password);
    const tl = new Tiles(this.src, m.id, m.w, m.h, { onchange: () => this.V.draw(), cfg: hash(m.hidden) + (m.page ? 'p' + m.page : ''), image: m.type === 'image' }); tl.onerror = (e) => { if (!this.warned) { this.warned = true; fail(e, 'No se pudo dibujar el plano'); } }; this.V.page(m.w, m.h, tl); this.tl = tl; this.V.draw();
  }
  bind() {
    const V = this.V;
    V.on('move', () => { this.moved = true; }).on('grab', (n) => { if (n === 1 && this.mode !== 'free') this.setMode('free'); }).on('turn', () => (this.mode === 'head' ? (this.setMode('follow'), true) : true)).on('rest', () => { this.dragV = null; this.saveView(); }).on('tap', (p) => this.tap(p)).on('hold', (p) => this.hold(p)).on('frame', () => this.tick());
    V.over.push((c) => this.draw(c));
  }
  restore({ at, fit }) {
    const v = this.m.view; this.lay0();
    if (at) { this.V.fit(); this.center(at[0], at[1], 1); } else if (v && !fit) { Object.assign(this.V, v); this.V.clamp(); } else if (this.F) { const c = this.F.center(); this.V.fit(c.slice(2)); } else this.V.fit();
    this.V.draw();
  }
  saveView() { const { cx, cy, k, rot } = this.V; this.m.view = { cx, cy, k, rot }; clearTimeout(this.svT); this.svT = setTimeout(() => db.put('maps', this.m).catch(() => {}), 700); }
  destroy() { cur = null; document.documentElement.style.removeProperty('--bh'); clearTimeout(this.svT); db.put('maps', this.m).catch(() => {}); this.avg?.stop(); this.off.forEach((f) => f()); this.ro.disconnect(); this.V.destroy(); S.map = S.frame = null; if (!T.rec.live || T.rec.paused) { keepAwake(false); if (!T.rec.live) gps.stop(); } changed.emit('maps'); }

  // ── Índice: posición en la página de cada registro, para no recalcular en cada cuadro
  pageOf(a) { const o = new Float64Array(a.length * 2); for (let i = 0; i < a.length; i++) { const p = this.F.page(a[i][0], a[i][1]) || [NaN, NaN]; o[2 * i] = p[0]; o[2 * i + 1] = p[1]; } return o; }
  index() {
    this.pts = []; this.lines = []; this.meas = []; this.lay = []; if (!this.F) return; const mg = Math.max(this.m.w, this.m.h) * 0.05, inside = (p) => p && p[0] > -mg && p[1] > -mg && p[0] < this.m.w + mg && p[1] < this.m.h + mg;
    for (const f of S.feats) { if (!S.set.others && f.map !== this.m.id) continue; if (f.kind === 'point') { const p = this.F.page(f.lon, f.lat); if (inside(p)) this.pts.push({ f, x: p[0], y: p[1] }); } else { const a = this.pageOf(f.pts); let ok = false; for (let i = 0; i < a.length; i += 2) if (inside([a[i], a[i + 1]])) { ok = true; break; } if (ok) (f.kind === 'track' ? this.lines : this.meas).push({ f, a }); } }
    for (const l of S.layers) if (l.on !== false && (!l.map || l.map === this.m.id)) for (const q of l.feats) { try { if (q.type === 'Point') { const p = this.F.page(...q.c); if (inside(p)) this.lay.push({ l, q, x: p[0], y: p[1] }); } else this.lay.push({ l, q, r: q.c.map((r) => this.pageOf(r)) }); } catch { /* geometría inválida */ } }
    this.recA = null;
  }

  // ── Posición y brújula
  onGps() {
    const p = gps.pos; if (p && this.F) { const q = this.F.page(p.lon, p.lat); if (q) { const n = { x: q[0], y: q[1], acc: p.acc, t: performance.now() }; const o = this.P; this.P = o ? { ...n, fx: this.px ?? o.x, fy: this.py ?? o.y } : { ...n, fx: q[0], fy: q[1] }; this.north = this.F.north(q[0], q[1]); this.mpuP = this.F.mpu(q[0], q[1]); if (!o && this.wantFix) { this.wantFix = false; this.locate(); } } }
    this.lb.classList.toggle('search', gps.state === 'search'); this.chips(); this.read(); this.navPanel(); this.V?.draw();
  }
  onCompass() { const t = compass.true(); if (t === null) { this.tapeMsg(); if (this.hdg !== null) { this.hdg = null; this.V.draw(); } return; } if (this.hdg === null || this.hdg === undefined || Math.abs(diff(t, this.hdg)) > 0.25) { this.hdg = t; this.V.draw(); } this.drawTape(); }
  tapeMsg() { const q = compass.quality(); this.tapeBtn.classList.toggle('msg', true); this.tmsg.textContent = q.t; this.hd.textContent = ''; G.tape(this.tp, { h: null }); }
  drawTape() {
    const n = performance.now(); if (n - (this.tapeT || 0) < 30) return; this.tapeT = n; const p = this.here() || gps.pos, code = crs(), a = refAz(this.hdg, p?.lon, p?.lat, code); this.tapeBtn.classList.remove('msg'); const d = this.dest && gps.pos ? refAz(inverse(gps.pos.lon, gps.pos.lat, this.dest.lon, this.dest.lat).az, p?.lon, p?.lat, code) : NaN;
    G.tape(this.tp, { h: a, dest: d, theme: document.documentElement.dataset.theme }); const s = fm.az(a) + (S.set.north === 'mag' ? ' M' : S.set.north === 'grid' ? ' C' : ''); if (this.hd.textContent !== s) this.hd.textContent = s; const q = compass.quality().k; if (this.hd.dataset.q !== q) this.hd.dataset.q = q; this.navPanel();
  }
  async tapTape() { if (compass.state === 'ask' || compass.state === 'denied') { if (await compass.start(true) === 'denied') sensorHelp(); this.onCompass(); return; } openCompass({ map: this }); }
  setMode(m) { this.mode = m; this.V.lockCenter = m !== 'free'; this.lb.classList.toggle('on', m !== 'free'); this.lb.replaceChildren(icon(m === 'head' ? 'compass' : m === 'follow' ? 'locatefix' : 'locate')); this.lb.setAttribute('aria-label', m === 'free' ? 'Ir a mi posición' : m === 'follow' ? 'Girar el plano con la brújula' : 'Dejar de girar el plano'); this.read(); this.V.draw(); }
  locate() {
    if (!this.F) { toast('Primero hay que georreferenciar el plano', { action: 'Hacerlo', onaction: () => mapInfo(this) }); return; }
    if (gps.state === 'denied') { sheet({ title: 'Permiso de ubicación', body: h('div', { class: 'prose' }, h('p', null, 'El navegador tiene bloqueada la ubicación para esta app.'), h('p', null, 'En Chrome: toca el candado junto a la dirección, abre Permisos y activa Ubicación. Si ya instalaste la app: mantén presionado su ícono, entra a Información de la app, Permisos, Ubicación, y escoge «Permitir mientras se usa» con ubicación precisa.')), actions: [btn('Volver a intentar', { cls: 'primary', onclick: () => { gps.start(); history.back(); } })] }); return; }
    gps.start(); if (!this.P) { this.wantFix = true; toast('Buscando satélites. A cielo abierto tarda menos de un minuto.'); this.onGps(); return; }
    if (this.mode === 'free') { this.setMode('follow'); const k = Math.max(this.V.k, this.fitK() * 2.6); if (!this.F.inside(this.P.x, this.P.y)) { this.setMode('free'); this.V.fit(this.boxWith([[this.P.x, this.P.y], this.F.center()]), { ms: 420, m: 60 }); return; } this.V.go({ cx: this.P.x, cy: this.P.y, k }, 420); } else if (this.mode === 'follow') { if (compass.true() === null) { toast(compass.quality().t); return; } this.setMode('head'); } else { this.setMode('follow'); this.northUp(); }
    vibrate(8);
  }
  fitK() { const c = this.F ? this.F.center() : [0, 0, 0, 0, this.m.w, this.m.h]; return Math.min(this.V.W / (c[4] - c[2]), this.V.H / (c[5] - c[3])); }
  boxWith(a) { const x = a.map((p) => p[0]), y = a.map((p) => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }
  northUp() { const V = this.V, p = this.F ? this.F.north(V.cx, V.cy) : 0; if (this.mode === 'head') this.setMode('follow'); const up = ((-p) % 360 + 360) % 360; const near = Math.abs(diff(V.rot, up)) < 0.6; this.V.go({ rot: near ? 0 : up }, 300); if (near && Math.abs(diff(up, 0)) > 2) toast('Plano derecho, como está impreso'); else if (Math.abs(diff(up, 0)) > 2) toast('Norte verdadero arriba'); this.saveView(); }
  center(lon, lat, zoom) { const p = this.F?.page(lon, lat); if (!p) return false; this.setMode('free'); this.V.go({ cx: p[0], cy: p[1], k: zoom ? Math.max(this.V.k, this.fitK() * 3) : this.V.k }, 420); return true; }
  tick() {
    const p = this.P; if (p) { const u = Math.min(1, (performance.now() - p.t) / 650), e = 1 - (1 - u) ** 3; this.px = p.fx + (p.x - p.fx) * e; this.py = p.fy + (p.y - p.fy) * e; if (u < 1) this.V.draw(); if (this.mode !== 'free' && !this.V.anim) { this.V.cx = this.px; this.V.cy = this.py; if (this.mode === 'head' && this.hdg !== null) { const to = ((-(this.north || 0) - this.hdg) % 360 + 360) % 360, d = diff(to, this.V.rot); this.V.rot = Math.abs(d) < 0.15 ? to : (this.V.rot + d * 0.25 + 360) % 360; if (Math.abs(d) >= 0.15) this.V.draw(); } } }
    const r = this.V.rot + (this.F ? this.F.north(this.V.cx, this.V.cy) : 0); this.nb.firstChild.style.transform = `rotate(${r}deg)`; if (this.moved) { this.moved = false; this.readSoon(); }
  }
  // Punto del que se muestran las coordenadas: mi posición si la sigo, si no el centro del plano.
  here() { if (!this.F) return null; if (this.mode !== 'free' && gps.pos) return { ...gps.pos, me: true }; const g = this.F.ll(this.V?.cx ?? 0, this.V?.cy ?? 0); return g && { lon: g[0], lat: g[1] }; }
  readSoon() { if (!this.rdT) this.rdT = setTimeout(() => { this.rdT = 0; this.read(); }, 90); }
  read() {
    if (!this.V) return; const p = this.here(), g = gps.pos; if (!p) { this.rdA.textContent = 'Este plano no tiene coordenadas'; this.rdB.textContent = 'Toca su nombre para georreferenciarlo'; return; }
    const c = crs(), f = C.format(c, p.lon, p.lat, { dec: 1, geo: S.set.geo }); this.rdB.replaceChildren(h('i', null, f.la), f.a, h('i', null, f.lb), f.b); const a = [];
    if (p.me) { a.push(gps.state === 'stale' ? `Última posición, ${fm.ago(p.t)}` : `Mi posición ±${Math.max(1, Math.round(p.acc))} m`); if (p.msl !== null) a.push(`${C.num(p.msl, 0)} m s. n. m.`); } else { a.push('Centro del plano'); if (g) { const r = inverse(g.lon, g.lat, p.lon, p.lat); a.push(`a ${fm.dist(r.d)}, ${fm.az(refAz(r.az, g.lon, g.lat, c))} de mí`); } }
    this.rdA.replaceChildren(...a.map((t) => h('span', null, t)));
  }
  chips() {
    let t = ''; this.chipK = ''; if (gps.state === 'denied') { t = 'Ubicación bloqueada. Toca para activarla'; this.chipK = 'perm'; } else if (this.F && this.P && !this.F.inside(this.P.x, this.P.y)) { const c = this.F.center(), g = this.F.ll(c[0], c[1]); if (g && gps.pos) { const r = inverse(gps.pos.lon, gps.pos.lat, g[0], g[1]); t = `Estás fuera del plano: queda a ${fm.dist(r.d)}, rumbo ${fm.az(refAz(r.az, gps.pos.lon, gps.pos.lat, crs()))}`; this.chipK = 'out'; } } else if (gps.state === 'search') t = gps.fails > 1 ? 'Sin señal todavía. Revisa que la ubicación del celular esté encendida' : 'Buscando satélites…'; else if (gps.state === 'none') t = 'Este equipo no tiene GPS';
    this.chip.hidden = !t; this.chip.textContent = t;
  }
  chipTap() { if (this.chipK === 'perm') this.locate(); else if (this.chipK === 'out') this.V.fit(this.boxWith([[this.P.x, this.P.y], this.F.center()]), { ms: 420, m: 60 }); }

  // ── Dibujo sobre el plano
  draw(c) {
    const V = this.V, F = this.F; if (!F) { if (this.tool === 'georef') this.geo?.draw(c); return; } const up = V.rot + (this.north0 ??= F.north(...F.center().slice(0, 2))), L = S.set.labels, boxes = [], show = S.set.show || {};
    const vis = (x, y, m = 30) => x > -m && y > -m && x < V.W + m && y < V.H + m;
    const label = (s, x, y, o) => { c.font = `700 ${o?.size || 12.5}px ${G.FONT}`; const w = c.measureText(s).width / 2 + 3, b = [x - w, y - 8, x + w, y + 8]; if (!o?.force && boxes.some((q) => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1])) return; boxes.push(b); G.text(c, s, x, y, o); };
    for (const { l, q, r, x, y } of this.lay) { const k = l.color; if (r) { r.forEach((a) => G.poly(c, V, a, { color: k, w: 2.6, cw: 2.4, close: q.type === 'Polygon', fill: q.type === 'Polygon' ? k + '22' : null })); if (L && q.name && q.type === 'Polygon') { let sx = 0, sy = 0; const n = r[0].length / 2; for (let i = 0; i < n; i++) { sx += r[0][2 * i]; sy += r[0][2 * i + 1]; } const p = V.xy(sx / n, sy / n); if (vis(...p)) label(q.name, p[0], p[1], { color: '#0E2127' }); } } else { const p = V.xy(x, y); if (!vis(...p)) continue; c.beginPath(); c.arc(p[0], p[1], 5.5, 0, 7); c.fillStyle = k; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke(); if (L && q.name) label(q.name, p[0], p[1] + 15, { size: 12 }); } }
    if (show.meas !== false) for (const { f, a } of this.meas) { G.poly(c, V, a, { color: G.COL.meas, w: 3, close: f.closed, fill: f.closed ? 'rgba(107,63,160,.12)' : null }); if (L) { const n = Math.floor(a.length / 4) * 2, p = V.xy(a[n], a[n + 1]); if (vis(...p)) label(f.name, p[0], p[1] - 12, { color: G.COL.meas }); } }
    if (show.tracks !== false) for (const { f, a } of this.lines) G.poly(c, V, a, { color: this.sel === f.id ? '#0E2127' : G.COL.track, w: 3.4, seg: f.seg?.length ? f.seg : [0] });
    if (T.rec.t) { const t = T.rec.t; if (!this.recA || this.recN !== t.pts.length || this.recI !== t.id) { this.recA = this.pageOf(t.pts); this.recN = t.pts.length; this.recI = t.id; } G.poly(c, V, this.recA, { color: G.COL.track, w: 5, seg: t.seg.length ? t.seg : [0], dash: T.rec.paused ? [8, 8] : null }); }
    if (show.pts !== false) { const many = this.pts.filter((p) => vis(...V.xy(p.x, p.y))).length > 90; for (const { f, x, y } of this.pts) { const p = V.xy(x, y); if (!vis(...p)) continue; if (f.st) G.struct(c, p[0], p[1], f.st, up, { sel: this.sel === f.id }); else G.marker(c, p[0], p[1], f.type, { sel: this.sel === f.id, small: many }); if (L && !many) label(f.name, p[0], p[1] + (f.st ? 28 : 24), {}); } }
    if (this.dest) { const p = F.page(this.dest.lon, this.dest.lat); if (p) { const q = V.xy(...p); if (this.P) { const a = V.xy(this.px ?? this.P.x, this.py ?? this.P.y); c.lineCap = 'round'; for (const [w, k] of [[6, 'rgba(255,255,255,.9)'], [3, G.COL.dest]]) { c.setLineDash(w === 3 ? [2, 9] : []); c.lineWidth = w; c.strokeStyle = k; c.beginPath(); c.moveTo(...a); c.lineTo(...q); c.stroke(); } c.setLineDash([]); } G.target(c, ...q); label(this.dest.name, q[0], q[1] + 13, { color: G.COL.dest, force: true }); if (!vis(...q, 0)) G.edge(c, V, ...q, G.COL.dest, this.inset()); } }
    if (this.tool === 'measure') this.drawMeasure(c, label);
    if (this.P) { const x = this.px ?? this.P.x, y = this.py ?? this.P.y, p = V.xy(x, y); if (vis(...p, 60)) G.position(c, p[0], p[1], { r: this.P.acc / this.mpuP * V.k, hdg: this.hdg === null || this.hdg === undefined ? null : this.hdg + (this.north || 0) + V.rot, stale: gps.state !== 'ok' }); else if (this.mode === 'free') G.edge(c, V, ...p, G.COL.pos, this.inset()); }
    if (this.mode === 'free' && this.tool !== 'georef') G.cross(c, V.ox, V.oy); if (this.tool === 'georef') this.geo?.draw(c);
    G.scalebar(c, 14, V.H - V.pad.b - 14, F.mpu(V.cx, V.cy) / V.k);
  }
  inset() { return { x: 24 + this.V.pad.r / 2, t: 18, b: 34 + this.V.pad.b }; }

  // ── Toques
  hit(p, r = 26) { let b = null, d = r; for (const q of this.pts || []) { const s = this.V.xy(q.x, q.y), e = Math.hypot(s[0] - p[0], s[1] - p[1]); if (e < d) { d = e; b = q.f; } } return b; }
  tap(p) {
    if (this.tool === 'measure') { this.addVertex(p); return; } if (this.tool === 'pick') { const g = this.F.ll(...this.V.inv(...p)); this.pick?.(g); return; } if (this.tool === 'georef') { this.V.go({ cx: this.V.inv(...p)[0], cy: this.V.inv(...p)[1] }, 220); return; }
    const f = this.hit(p); if (f) { this.openFeat(f); return; } for (const { l, q, r, x, y } of this.lay || []) { if (!r) { const s = this.V.xy(x, y); if (Math.hypot(s[0] - p[0], s[1] - p[1]) < 18) { this.layerInfo(l, q); return; } } }
    const t = this.near(p); if (t) this.openFeat(t);
  }
  near(p) { let b = null, d = 14; for (const { f, a } of [...(this.lines || []), ...(this.meas || [])]) for (let i = 2; i < a.length; i += 2) { const u = this.V.xy(a[i - 2], a[i - 1]), v = this.V.xy(a[i], a[i + 1]), l = (v[0] - u[0]) ** 2 + (v[1] - u[1]) ** 2 || 1, k = Math.max(0, Math.min(1, ((p[0] - u[0]) * (v[0] - u[0]) + (p[1] - u[1]) * (v[1] - u[1])) / l)), e = Math.hypot(u[0] + k * (v[0] - u[0]) - p[0], u[1] + k * (v[1] - u[1]) - p[1]); if (e < d) { d = e; b = f; } } return b; }
  layerInfo(l, q) { sheet({ title: q.name || l.name, body: h('dl', { class: 'dl' }, Object.entries(q.attrs || {}).filter(([, v]) => v !== null && v !== '').slice(0, 40).map(([k, v]) => [h('dt', null, k), h('dd', null, String(v))])), actions: [q.type === 'Point' && btn('Ir aquí', { ic: 'nav', cls: 'primary', onclick: async () => { history.back(); this.setDest({ lon: q.c[0], lat: q.c[1], name: q.name || l.name }); } })] }); }
  async openFeat(f) { this.sel = f.id; this.V.draw(); await openPoint(f, this); this.sel = null; this.V?.draw(); }
  async hold(p) {
    if (!this.F || this.tool) return; vibrate(14); const g = this.F.ll(...this.V.inv(...p)); if (!g) return; const code = crs(), f = C.format(code, g[0], g[1], { dec: 1, geo: S.set.geo });
    const r = await menu(`${f.la} ${f.a}, ${f.lb} ${f.b}`, [{ id: 'mark', ic: 'pinplus', label: 'Marcar aquí' }, { id: 'go', ic: 'nav', label: 'Ir aquí' }, { id: 'meas', ic: 'ruler', label: 'Medir desde aquí' }, { id: 'copy', ic: 'copy', label: 'Copiar coordenada', sub: C.shortName(code) }]);
    if (r === 'mark') this.newPoint({ lon: g[0], lat: g[1], src: 'map' }); else if (r === 'go') this.setDest({ lon: g[0], lat: g[1], name: 'Destino' }); else if (r === 'meas') { this.measure(); this.addLL(g); } else if (r === 'copy') copyText(f.copy);
  }

  // ── Marcar
  needGeo() { if (this.F) return false; toast('Este plano no tiene coordenadas. Georreferéncialo primero.', { action: 'Hacerlo', onaction: () => mapInfo(this) }); return true; }
  async mark() {
    if (this.needGeo()) return; const ok = gps.pos && gps.state !== 'search', a = ok ? `±${Math.max(1, Math.round(gps.pos.acc))} m${gps.state === 'stale' ? ', señal perdida' : ''}` : 'Esperando señal del GPS';
    const r = await menu('Marcar un punto', [{ id: 'gps', ic: 'locatefix', label: 'En mi posición', sub: a, off: !ok }, { id: 'avg', ic: 'timer', label: 'Promediar 30 segundos', sub: 'Más preciso: deja el celular quieto', off: !ok }, { id: 'photo', ic: 'camera', label: 'Tomar foto aquí', sub: 'Guarda posición, rumbo y hora', off: !ok }, { id: 'tap', ic: 'tap', label: 'Tocar en el plano' }, { id: 'coord', ic: 'edit', label: 'Escribir la coordenada' }, { id: 'st', ic: 'plane', label: 'Rumbo y buzamiento', sub: 'Con el celular apoyado en el plano de roca' }]);
    if (r === 'gps') this.newPoint({ ...this.fix(), src: 'gps' }); else if (r === 'avg') this.averaged(); else if (r === 'photo') { const f = this.fix(), hd = compass.true(); const p = await addPhoto(null, { camera: true, hd }); if (p) this.newPoint({ ...f, src: 'gps', type: 'foto', hd, photos: [p] }, 'Foto'); } else if (r === 'tap') this.picking('Toca el sitio en el plano', (g) => this.newPoint({ lon: g[0], lat: g[1], src: 'map' })); else if (r === 'coord') { const g = await askCoord('Marcar por coordenada', this); if (g) { await this.newPoint({ ...g, src: 'coord' }); } } else if (r === 'st') openCompass({ map: this, tab: 'plano' });
  }
  fix() { const { lon, lat, alt, msl, acc, t } = gps.pos; return { lon, lat, alt, msl, acc, t }; }
  async newPoint(p, base) { const f = { id: db.id(), kind: 'point', map: this.m.id, name: nextName(base || 'Punto'), type: 'punto', note: '', photos: [], t: Date.now(), ...p }; try { await putFeat(f); } catch (e) { fail(e, db.isFull(e) ? 'El celular no tiene espacio' : 'No se guardó el punto'); return null; } vibrate(20); const q = this.F.page(f.lon, f.lat); if (q && !(q[0] > 0 && q[1] > 0 && q[0] < this.m.w && q[1] < this.m.h)) toast('El punto quedó guardado, pero cae fuera de este plano'); else if (f.src === 'coord') this.center(f.lon, f.lat, true); this.sel = f.id; this.V.draw(); await openPoint(f, this, { fresh: true }); this.sel = null; this.V?.draw(); return f; }
  averaged() {
    const o = h('p', { class: 'big' }, '…'), s2 = h('p', { class: 'dim' }, 'Reuniendo lecturas del GPS'), bar = h('progress', { max: 30, value: 0 }); let take = true; const a = (this.avg = average(30, (m, n, s) => { if (s !== undefined) bar.value = s; if (m) { o.textContent = `±${Math.max(1, Math.round(m.acc))} m`; s2.textContent = `${n} ${n === 1 ? 'lectura' : 'lecturas'}, dispersión ${C.num(m.sd, 1)} m`; } }));
    const s = sheet({ title: 'Promediando la posición', body: [o, s2, bar], actions: [btn('Cancelar', { cls: 'ghost', onclick: () => { take = false; s.close(); } }), btn('Usar ya', { cls: 'primary', onclick: () => a.stop() })], onclose: () => { a.stop(); } }); s.el.querySelector('header button').addEventListener('click', () => { take = false; });
    a.done.then(async (m) => { this.avg = null; await s.close(); if (take && m) this.newPoint({ lon: m.lon, lat: m.lat, alt: m.alt, msl: m.msl, acc: m.acc, n: m.n, src: 'avg' }); });
  }
  picking(msg, fn) { this.endTool(); this.tool = 'pick'; this.V.fast = true; this.pick = (g) => { if (!g) return; this.endTool(); fn(g); }; this.panels(); this.pickMsg = msg; this.panels(); }
  endTool() { this.tool = null; this.pick = null; this.V.fast = false; this.V.cb.drag = null; this.ms = null; this.panels(); this.V.draw(); }

  // ── Medir
  measure() { if (this.needGeo()) return; if (this.tool === 'measure') { this.endTool(); return; } this.endTool(); this.tool = 'measure'; this.ms = { p: [], closed: false }; this.V.fast = true; this.V.on('drag', (p, o) => { if (this.dragV === null || this.dragV === undefined) { this.dragV = -1; this.ms.p.forEach((q, i) => { const s = this.V.xy(...this.F.page(...q)); if (Math.hypot(s[0] - o[0], s[1] - o[1]) < 24) this.dragV = i; }); } if (this.dragV < 0) return false; const g = this.F.ll(...this.V.inv(...p)); if (g) { this.ms.p[this.dragV] = g; this.panels(); this.V.draw(); } return true; }); this.panels(); }
  addVertex(p) { const g = this.F.ll(...this.V.inv(...p)); if (g) this.addLL(g); }
  addLL(g) { this.ms.p.push([g[0], g[1]]); vibrate(8); this.panels(); this.V.draw(); }
  drawMeasure(c, label) { const { p, closed } = this.ms; if (!p.length) return; const a = this.pageOf(p); G.poly(c, this.V, a, { color: G.COL.meas, w: 3.4, close: closed && p.length > 2, fill: closed ? 'rgba(107,63,160,.16)' : null }); p.forEach((q, i) => { const s = this.V.xy(a[2 * i], a[2 * i + 1]); G.vertex(c, ...s, i === p.length - 1); if (i) { const z = this.V.xy(a[2 * i - 2], a[2 * i - 1]); if (Math.hypot(z[0] - s[0], z[1] - s[1]) > 60) label(fm.dist(inverse(...p[i - 1], ...q).d), (z[0] + s[0]) / 2, (z[1] + s[1]) / 2 - 11, { color: G.COL.meas }); } }); }
  async saveMeasure() { const { p, closed } = this.ms; const f = { id: db.id(), kind: 'measure', map: this.m.id, name: nextName(closed ? 'Área' : 'Distancia'), closed, pts: p, len: length(p, closed), area: closed ? areaOf(p) : 0, t: Date.now(), note: '' }; await putFeat(f); this.endTool(); toast(`${f.name} guardada`, { action: 'Ver', onaction: () => this.openFeat(f) }); }

  // ── Recorrido
  async track() { if (!T.rec.live) { if (gps.state === 'denied') { this.locate(); return; } await T.start(); toast(native ? 'Grabando el recorrido. Puedes apagar la pantalla.' : 'Grabando. Con la pantalla apagada se detiene.', native ? { ms: 6000 } : { ms: 8000, action: 'Modo bolsillo', onaction: pocket }); vibrate(20); } else if (T.rec.paused) T.resume(); else T.pause(); }
  async finish() { const r = T.rec.t; if (!r) return; if (r.pts.length < 2) { if (await ask({ title: 'Recorrido vacío', text: 'Todavía no hay movimiento registrado. ¿Lo descarto?', ok: 'Descartar', danger: true })) T.finish(false); return; } const f = await T.finish(); if (f) { this.openFeat(f); } }

  // ── Ir a un destino
  async goto() {
    if (this.needGeo()) return; const near = this.pts.length || S.feats.some((f) => f.kind === 'point'); const r = await menu('Ir a', [this.dest && { id: 'end', ic: 'close', label: 'Quitar el destino', sub: this.dest.name }, { id: 'coord', ic: 'edit', label: 'Escribir la coordenada', sub: 'En cualquier sistema' }, { id: 'pt', ic: 'pin', label: 'Un punto guardado', off: !near }, { id: 'tap', ic: 'tap', label: 'Tocar en el plano' }]);
    if (r === 'end') this.setDest(null); else if (r === 'coord') { const g = await askCoord('Ir a una coordenada', this); if (g) this.setDest({ ...g, name: g.name || 'Destino' }); } else if (r === 'tap') this.picking('Toca el destino en el plano', (g) => this.setDest({ lon: g[0], lat: g[1], name: 'Destino' })); else if (r === 'pt') openRecords({ map: this, pick: (f) => this.setDest({ lon: f.lon, lat: f.lat, name: f.name }) });
  }
  setDest(d) { this.dest = d; this.arr = false; this.panels(); this.lay0(); if (d) { const p = this.F.page(d.lon, d.lat); if (!p) return; this.setMode('free'); if (this.P) this.V.fit(this.boxWith([[this.P.x, this.P.y], p]), { ms: 460, m: 70 }); else this.V.go({ cx: p[0], cy: p[1] }, 420); gps.start(); } this.V.draw(); this.tapeT = 0; }
  navPanel() {
    const e = this.navEl; if (!e || !this.dest) return; const g = gps.pos; if (!g) { e.d.textContent = 'Esperando el GPS'; return; } const r = inverse(g.lon, g.lat, this.dest.lon, this.dest.lat), a = refAz(r.az, g.lon, g.lat, crs()), t = this.hdg === null || this.hdg === undefined ? null : diff(r.az, this.hdg);
    e.d.textContent = fm.dist(r.d); const k = r.d < Math.max(8, g.acc); e.t.textContent = k ? 'Llegaste, dentro de la precisión del GPS' : t === null ? `Azimut ${fm.az(a)}` : Math.abs(t) < 8 ? `Azimut ${fm.az(a)}, sigue derecho` : `Azimut ${fm.az(a)}, gira ${Math.abs(Math.round(t))}° a la ${t > 0 ? 'derecha' : 'izquierda'}`; e.a.style.transform = `rotate(${(t ?? r.az) }deg)`; e.root.classList.toggle('ok', k);
    if (k && !this.arr) { this.arr = true; vibrate([80, 60, 80]); toast(`Llegaste a ${this.dest.name}`, { kind: 'good' }); } else if (r.d > Math.max(20, g.acc * 2.5)) this.arr = false;
  }

  // ── Paneles inferiores
  panels() {
    const o = []; this.recBtn.classList.toggle('on', T.rec.live); this.recBtn.lastChild.textContent = !T.rec.live ? 'Recorrido' : T.rec.paused ? 'Continuar' : 'Pausar'; this.recBtn.firstChild.replaceWith(icon(!T.rec.live ? 'track' : T.rec.paused ? 'play' : 'pause'));
    if (this.dest) { if (!this.navEl) { const a = icon('needle'), d = h('b'), t = h('small'); a.setAttribute('class', 'ic arrow'); this.navEl = { a, d, t, root: h('div', { class: 'panel nav' }, h('span', { class: 'rose' }, a), h('div', { class: 'pt' }, h('span', { class: 'nm' }), d, t), iconBtn('close', 'Quitar el destino', { onclick: () => this.setDest(null) })) }; } this.navEl.root.querySelector('.nm').textContent = this.dest.name; o.push(this.navEl.root); this.navPanel(); } else this.navEl = null;
    if (T.rec.t) { const r = T.rec.t, z = r.pts.at(-1); if (!this.recEl) this.recEl = h('div', { class: 'panel rec' }, h('i', { class: 'dot' }), h('div', { class: 'pt row' }, h('b'), h('b'), h('small')), !native && iconBtn('lock', 'Modo bolsillo: pantalla negra y toques bloqueados', { onclick: pocket }), btn('Terminar', { cls: 'small', onclick: () => this.finish() })); const [a, b, s] = this.recEl.querySelectorAll('b,small'); a.textContent = fm.time(T.elapsed()); b.textContent = fm.dist(r.dist); s.textContent = T.rec.paused ? 'En pausa' : z?.[5] > 0.3 ? `${C.num(z[5] * 3.6, 1)} km/h` : `${r.pts.length} ${r.pts.length === 1 ? 'punto' : 'puntos'}`; this.recEl.classList.toggle('paused', T.rec.paused); o.push(this.recEl); } else this.recEl = null;
    if (this.tool === 'measure') { const { p, closed } = this.ms, L = length(p, closed), z = p.length > 1 ? inverse(...p.at(-2), ...p.at(-1)) : null; o.push(h('div', { class: 'panel meas' }, h('div', { class: 'pr' }, segmented([[0, 'Distancia'], [1, 'Área']], +closed, (v) => { this.ms.closed = !!+v; this.panels(); this.V.draw(); }, 'Qué medir'), iconBtn('close', 'Cerrar la medición', { onclick: () => this.endTool() })), h('div', { class: 'pt' }, h('b', { class: 'xl' }, p.length < 2 ? 'Toca el plano' : closed ? (p.length > 2 ? fm.area(areaOf(p)) : 'Marca 3 vértices') : fm.dist(L)), h('small', null, p.length < 2 ? 'Cada toque agrega un vértice. Puedes arrastrarlos.' : closed && p.length > 2 ? `Perímetro ${fm.dist(L)}` : `Último tramo ${fm.dist(z.d)}, azimut ${fm.az(refAz(z.az, ...p.at(-2), crs()))}`)), h('div', { class: 'pb' }, btn('Mi posición', { ic: 'locatefix', cls: 'small', disabled: !gps.pos, onclick: () => this.addLL([gps.pos.lon, gps.pos.lat]) }), btn('Deshacer', { ic: 'undo', cls: 'small', disabled: !p.length, onclick: () => { p.pop(); this.panels(); this.V.draw(); } }), btn('Guardar', { ic: 'save', cls: 'small primary', disabled: p.length < (closed ? 3 : 2), onclick: () => this.saveMeasure() })))); }
    if (this.tool === 'pick') o.push(h('div', { class: 'panel pick' }, icon('tap'), h('div', { class: 'pt' }, h('b', null, this.pickMsg)), iconBtn('close', 'Cancelar', { onclick: () => this.endTool() })));
    if (this.tool === 'georef' && this.geo) o.push(this.geo.panel());
    const sig = o.length + (this.tool || ''); if (sig !== this.psig || this.tool) { this.pn.replaceChildren(...o); this.psig = sig; } else o.forEach((e, i) => { if (this.pn.children[i] !== e) this.pn.replaceChildren(...o); }); this.scr?.el.classList.toggle('tooling', !!this.tool);
  }

  // ── Menú
  async more() {
    const r = await menu(this.m.name, [{ id: 'fit', ic: 'fit', label: 'Ver todo el plano' }, { id: 'find', ic: 'search', label: 'Buscar texto en el plano', off: this.m.type === 'image' }, { id: 'shot', ic: 'share', label: 'Compartir esta vista', sub: 'Imagen con escala, norte y coordenadas' }, { id: 'info', ic: 'info', label: 'Datos del plano', sub: 'Nombre, sistema, georreferencia y preparación para campo' }, { id: 'comp', ic: 'compass', label: 'Brújula' }, { id: 'conv', ic: 'convert', label: 'Convertidor de coordenadas' }]);
    if (r === 'fit') { this.setMode('free'); this.V.fit(undefined, { ms: 380, rot: 0 }); this.saveView(); } else if (r === 'info') mapInfo(this); else if (r === 'comp') openCompass({ map: this }); else if (r === 'conv') (await import('./converter.js')).openConverter(this); else if (r === 'shot') this.shot(); else if (r === 'find') this.find();
  }
  async find() {
    const list = h('div', { class: 'menu' }), inp = h('input', { type: 'search', placeholder: 'Por ejemplo: bocamina', enterkeyhint: 'search', autocomplete: 'off' }); let tx = null; const s = sheet({ title: 'Buscar en el plano', tall: true, body: [field('Texto', inp), list] }); inp.focus();
    const nz = (q) => q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); const go = () => { const q = nz(inp.value.trim()); if (!tx) return; if (!tx.length) { list.replaceChildren(h('p', { class: 'empty' }, 'Este PDF trae los textos como dibujo, así que no se pueden buscar. En QGIS, exporta con «Siempre exportar texto como objetos de texto».')); return; } const f = q.length < 2 ? [] : tx.filter((t) => nz(t.s).includes(q)).slice(0, 40); list.replaceChildren(...(f.length ? f.map((t) => h('button', { type: 'button', class: 'mi', onclick: async () => { await s.close(); this.setMode('free'); this.V.go({ cx: t.x, cy: t.y, k: Math.max(this.V.k, this.fitK() * 3.2) }, 480); } }, icon('search'), h('span', { class: 'ml' }, h('b', null, t.s)))) : q.length > 1 ? [h('p', { class: 'empty' }, 'No hay textos con esas letras.')] : [])); }; inp.addEventListener('input', go); list.replaceChildren(h('p', { class: 'empty' }, 'Leyendo los textos…')); try { tx = await this.src.text(); list.replaceChildren(); go(); } catch (e) { fail(e, 'No se pudo leer el texto'); }
  }
  async shot() {
    const V = this.V, k = V.dpr, W = this.cv.width - Math.round(V.pad.r * k), bh = Math.round(86 * k), t0 = Math.round(V.pad.t * k), H = this.cv.height - t0 - Math.round(V.pad.b * k), o = h('canvas'); o.width = W; o.height = H + bh; const c = o.getContext('2d'); await new Promise((r) => { V.draw(); requestAnimationFrame(() => requestAnimationFrame(r)); }); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H + bh); c.drawImage(this.cv, 0, t0, W, H, 0, 0, W, H); c.setTransform(k, 0, 0, k, 0, H); const w = W / k; c.fillStyle = '#0E2127'; c.fillRect(0, 0, w, 86);
    const L = { halo: null, align: 'left', color: '#fff' }; G.text(c, this.m.name.slice(0, 44), 14, 20, { ...L, size: 15 }); if (this.F) { const g = this.F.ll(V.cx, V.cy), f = C.format(crs(), g[0], g[1], { dec: 0, geo: S.set.geo }); G.text(c, `Centro: ${f.la} ${f.a}   ${f.lb} ${f.b}`, 14, 41, { ...L, size: 12.5, bold: false }); G.text(c, C.shortName(crs()), 14, 59, { ...L, size: 12, bold: false, color: '#B9CCD0' }); c.save(); c.translate(w - 34, 40); c.rotate((V.rot + this.F.north(V.cx, V.cy)) * Math.PI / 180); c.beginPath(); c.moveTo(0, -24); c.lineTo(9, 12); c.lineTo(0, 6); c.closePath(); c.fillStyle = '#FF6B7F'; c.fill(); c.beginPath(); c.moveTo(0, -24); c.lineTo(-9, 12); c.lineTo(0, 6); c.closePath(); c.fillStyle = '#fff'; c.fill(); G.text(c, 'N', 0, 24, { ...L, align: 'center', size: 12 }); c.restore(); } G.text(c, `${fm.day(Date.now())}, GeoPDF Campo`, 14, 75, { ...L, size: 11, bold: false, color: '#B9CCD0' });
    const b = await new Promise((r) => o.toBlob(r, 'image/jpeg', 0.92)); shareFiles([new File([b], fm.fileName(`${this.m.name} vista`) + '.jpg', { type: 'image/jpeg' })], this.m.name);
  }
  // Cambia marco, página o capas del PDF sin salir
  reload() { this.F = this.m.frames[this.m.active || 0] ? new Frame(this.m.frames[this.m.active || 0]) : null; S.frame = this.F; this.north0 = undefined; this.P = null; this.px = this.py = undefined; this.setSub(); this.index(); this.onGps(); this.read(); this.V.draw(); }
}
export { delFeats, mapName, decl, save };
