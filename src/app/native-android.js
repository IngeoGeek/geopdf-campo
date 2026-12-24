// Solo en el APK: compartir archivos con el menú de Android, guardar en Documentos y grabar recorridos con la pantalla apagada.
import { registerPlugin } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { App } from '@capacitor/app';
import { feed } from './sensors.js';
const Bg = registerPlugin('BackgroundGeolocation');
let id = null;
const b64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
export default {
  init() { App.addListener('backButton', ({ canGoBack }) => { if (canGoBack || history.state?.n) history.back(); else App.minimizeApp(); }); },
  async share(files, title) {
    const uris = []; for (const f of files) { const path = 'compartir/' + f.name; const step = 3 * 1024 * 1024; let first = true; for (let o = 0; o < f.size || first; o += step) { const data = await b64(f.slice(o, o + step)); if (first) await Filesystem.writeFile({ path, data, directory: Directory.Cache, recursive: true }); else await Filesystem.appendFile({ path, data, directory: Directory.Cache }); first = false; } uris.push((await Filesystem.getUri({ path, directory: Directory.Cache })).uri); }
    try { await Share.share({ title, files: uris, dialogTitle: 'Compartir o guardar' }); return true; } catch (e) { if (/cancel/i.test(e?.message || '')) return true; throw e; }
  },
  async trackStart() { if (id) return; id = await Bg.addWatcher({ backgroundTitle: 'GeoPDF Campo', backgroundMessage: 'Grabando el recorrido', requestPermissions: true, stale: false, distanceFilter: 2 }, (l, e) => { if (l) feed({ latitude: l.latitude, longitude: l.longitude, accuracy: l.accuracy, altitude: l.altitude, speed: l.speed, heading: l.bearing, altitudeAccuracy: l.altitudeAccuracy }, l.time || Date.now()); else if (e) console.warn(e); }); },
  async trackStop() { if (!id) return; const q = id; id = null; await Bg.removeWatcher({ id: q }); },
};
