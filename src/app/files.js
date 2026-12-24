// Compartir y descargar archivos; fotos con los datos estampados.
import { native } from './native.js';
import { toast, fail, sheet, btn, h } from './ui.js';
import { S, crs, mapName } from './state.js';
import * as db from './db.js';
import * as C from '../core/crs.js';
import * as fm from './fmt.js';
import { FONT } from './draw.js';
import { structText } from '../core/export.js';
import { quadrant } from '../core/orientation.js';

export function download(file) { const u = URL.createObjectURL(file), a = h('a', { href: u, download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
export async function shareFiles(files, title = 'GeoPDF Campo') {
  try {
    if (native?.share) { await native.share(files, title); return; }
    if (navigator.canShare?.({ files })) { try { await navigator.share({ files, title }); return; } catch (e) { if (e.name === 'AbortError') return; if (e.name !== 'NotAllowedError') throw e; const s = sheet({ title: 'Archivo listo', body: h('p', { class: 'prose' }, files.map((f) => f.name).join(', ')), actions: [btn('Descargar', { ic: 'download', onclick: () => { files.forEach(download); s.close(); } }), btn('Compartir', { ic: 'share', cls: 'primary', onclick: async () => { try { await navigator.share({ files, title }); } catch { /* cancelado */ } s.close(); } })] }); return; } }
    files.forEach(download); toast(files.length > 1 ? `${files.length} archivos en Descargas` : `${files[0].name} quedó en Descargas`);
  } catch (e) { fail(e, 'No se pudo compartir'); }
}

// Reduce la foto y la guarda; devuelve el id.
export async function storePhoto(file, extra = {}) {
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, 2400 / Math.max(b.width, b.height)), cv = h('canvas'); cv.width = Math.round(b.width * k); cv.height = Math.round(b.height * k); const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(b, 0, 0, cv.width, cv.height); b.close();
  const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.86)); const id = db.id(); await db.put('photos', { id, blob, w: cv.width, h: cv.height, t: file.lastModified && Date.now() - file.lastModified > 120000 ? file.lastModified : Date.now(), ...extra }); return id;
}
// Foto con franja de datos: nombre, coordenadas, altura, rumbo, fecha y plano.
export async function stamped(ph, f) {
  const b = await createImageBitmap(ph.blob), W = b.width, H = b.height, cv = h('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'); c.drawImage(b, 0, 0); b.close(); const u = Math.min(W, H) / 30, pad = u * 0.9, code = typeof crs() === 'number' ? crs() : S.set.crs, g = C.format(code, f.lon, f.lat, { dec: 1 });
  const hd = Number.isFinite(ph.hd) ? ph.hd : f.hd, L = [f.name + (f.st ? `  ${structText(f.st)}` : ''), `${g.la} ${g.a}   ${g.lb} ${g.b}   ${C.shortName(code)}`, `Lat ${f.lat.toFixed(6)}  Lon ${f.lon.toFixed(6)}  WGS 84${f.acc ? `   ±${Math.max(1, Math.round(f.acc))} m` : ''}`, [Number.isFinite(f.msl) ? `Altura ${C.num(f.msl, 0)} m s. n. m.` : '', Number.isFinite(hd) ? `Vista hacia ${fm.az(hd)} (${quadrant(hd)})` : ''].filter(Boolean).join('   '), [fm.day(ph.t || f.t), mapName(f.map), S.set.person].filter(Boolean).join('   ')].filter(Boolean);
  const lh = u * 1.42, bh = lh * L.length + pad * 1.3; c.fillStyle = 'rgba(8,20,24,.74)'; c.fillRect(0, H - bh, W, bh); c.fillStyle = '#FF9A3D'; c.fillRect(0, H - bh, u * 0.35, bh); c.textBaseline = 'middle'; c.fillStyle = '#fff';
  L.forEach((s, i) => { let z = i ? u * 0.94 : u * 1.16; c.font = `${i ? 400 : 700} ${z}px ${FONT}`; const m = c.measureText(s).width, max = W - 2 * pad - u * 0.4; if (m > max) { z *= max / m; c.font = `${i ? 400 : 700} ${z}px ${FONT}`; } c.fillText(s, pad + u * 0.35, H - bh + pad * 0.7 + lh * (i + 0.5)); });
  return new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9));
}
export async function photoBlob(id, f) { const p = await db.get('photos', id); if (!p) return null; return S.set.stamp ? stamped(p, f) : p.blob; }
