// Almacenamiento local (IndexedDB). Nada sale del celular.
let dbp;
const STORES = { maps: 'id', files: 'id', tiles: null, features: 'id', photos: 'id', layers: 'id', kv: null };
export function open() {
  return (dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open('geopdf-campo', 1);
    r.onupgradeneeded = () => { const d = r.result; for (const s in STORES) if (!d.objectStoreNames.contains(s)) { const o = d.createObjectStore(s, STORES[s] ? { keyPath: STORES[s] } : undefined); if (s === 'photos') o.createIndex('f', 'f'); } };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; ok(r.result); }; r.onerror = () => { dbp = null; no(r.error); };
  }));
}
async function run(store, mode, fn) {
  const d = await open();
  return new Promise((ok, no) => { const t = d.transaction(store, mode), rq = fn(t.objectStore(store)); let v; if (rq) rq.onsuccess = () => { v = rq.result; }; t.oncomplete = () => ok(v); t.onerror = t.onabort = () => no(t.error || new Error('Almacenamiento interrumpido')); });
}
export const get = (s, k) => run(s, 'readonly', (o) => o.get(k));
export const all = (s, q) => run(s, 'readonly', (o) => o.getAll(q));
export const keys = (s, q) => run(s, 'readonly', (o) => o.getAllKeys(q));
export const count = (s, q) => run(s, 'readonly', (o) => o.count(q));
export const put = (s, v, k) => run(s, 'readwrite', (o) => (k === undefined ? o.put(v) : o.put(v, k)));
export const putMany = (s, rows) => run(s, 'readwrite', (o) => { for (const [k, v] of rows) o.put(v, k); });
export const del = (s, k) => run(s, 'readwrite', (o) => o.delete(k));
export const clear = (s) => run(s, 'readwrite', (o) => o.clear());
export const prefix = (p) => IDBKeyRange.bound(p, p + '\uffff');
export const byIndex = (s, i, k) => run(s, 'readonly', (o) => o.index(i).getAll(k));
export const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const isFull = (e) => e?.name === 'QuotaExceededError' || /quota|space/i.test(e?.message || '');
