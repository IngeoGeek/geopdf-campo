// PDF protegidos (ISO 32000, manejador estándar). Muchos planos oficiales vienen protegidos contra edición:
// se abren sin clave, pero el nombre de su sistema de coordenadas está cifrado y hay que descifrarlo para ubicarlos bien.
import { cbc } from '@noble/ciphers/aes.js';
import { md5 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js';

const PAD = Uint8Array.of(0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08, 0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a);
const bin = (s) => Uint8Array.from(s || '', (c) => c.charCodeAt(0) & 255), txt = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, q) => n + q.length, 0)); let p = 0; for (const q of a) { o.set(q, p); p += q.length; } return o; };
const same = (a, b, n) => { for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false; return true; };
export function rc4(key, data) { const s = new Uint8Array(256), o = new Uint8Array(data.length); for (let i = 0; i < 256; i++) s[i] = i; for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; const t = s[i]; s[i] = s[j]; s[j] = t; } for (let k = 0, i = 0, j = 0; k < data.length; k++) { i = (i + 1) & 255; j = (j + s[i]) & 255; const t = s[i]; s[i] = s[j]; s[j] = t; o[k] = data[k] ^ s[(s[i] + s[j]) & 255]; } return o; }
const raw = (key, iv) => cbc(key, iv, { disablePadding: true });
const aes = (key, data) => { const n = (data.length - 16) & ~15; if (n <= 0) return new Uint8Array(0); const o = raw(key, data.slice(0, 16)).decrypt(data.slice(16, 16 + n)), p = o.at(-1); return p >= 1 && p <= 16 ? o.subarray(0, n - p) : o; };

// Algoritmo 2.B (revisión 6)
function hash6(pw, salt, u, r) {
  let k = sha256(cat(pw, salt, u)); if (r < 6) return k;
  for (let i = 0, e; i < 64 || e.at(-1) > i - 32; i++) { const one = cat(pw, k, u), k1 = new Uint8Array(one.length * 64); for (let j = 0; j < 64; j++) k1.set(one, j * one.length); e = raw(k.slice(0, 16), k.slice(16, 32)).encrypt(k1); let m = 0; for (let j = 0; j < 16; j++) m += e[j]; k = [sha256, sha384, sha512][m % 3](e); }
  return k.slice(0, 32);
}
// `d`: diccionario /Encrypt ya resuelto; `id`: primer identificador del archivo. Devuelve null si la contraseña no sirve.
export function decryptor(d, id, password = '') {
  const R = d.R, V = d.V || 0, O = bin(d.O), U = bin(d.U), P = d.P | 0, bits = d.Length || 40; if (d.Filter !== 'Standard' || ![1, 2, 4, 5].includes(V)) return null; let key = null;
  if (R >= 5) {
    const pw = new TextEncoder().encode(password.normalize('NFKC')).slice(0, 127), z = new Uint8Array(16), none = new Uint8Array(0), u = U.slice(0, 48);
    if (same(hash6(pw, U.slice(32, 40), none, R), U, 32)) key = raw(hash6(pw, U.slice(40, 48), none, R), z).decrypt(bin(d.UE).slice(0, 32));
    else if (same(hash6(pw, O.slice(32, 40), u, R), O, 32)) key = raw(hash6(pw, O.slice(40, 48), u, R), z).decrypt(bin(d.OE).slice(0, 32));
  } else {
    const n = R === 2 ? 5 : Math.min(16, (V === 4 ? 128 : bits) >> 3), pad = (b) => cat(b, PAD).slice(0, 32), pb = Uint8Array.of(P & 255, (P >> 8) & 255, (P >> 16) & 255, (P >>> 24) & 255);
    const make = (b) => { let k = md5(cat(pad(b), O.slice(0, 32), pb, bin(id), R >= 4 && d.EncryptMetadata === false ? Uint8Array.of(255, 255, 255, 255) : new Uint8Array(0))); if (R >= 3) for (let i = 0; i < 50; i++) k = md5(k.slice(0, n)); return k.slice(0, n); };
    const good = (k) => { if (R === 2) return same(rc4(k, PAD), U, 32); let x = rc4(k, md5(cat(PAD, bin(id)))); for (let i = 1; i < 20; i++) x = rc4(k.map((q) => q ^ i), x); return same(x, U, 16); };
    const own = (b) => { let k = md5(pad(b)); if (R >= 3) for (let i = 0; i < 50; i++) k = md5(k); k = k.slice(0, n); let x = O.slice(0, 32); if (R === 2) return rc4(k, x); for (let i = 19; i >= 0; i--) x = rc4(k.map((q) => q ^ i), x); return x; };
    const b = bin(password); for (const c of [b, own(b)]) { const k = make(c); if (good(k)) { key = k; break; } }
  }
  if (!key) return null;
  const way = (f) => (V < 4 ? 'V2' : f === undefined || f === 'Identity' ? 'None' : d.CF?.[f] || 'None'), sm = way(d.StmF), ss = way(d.StrF);
  const run = (m, b, n, g) => { if (m === 'None') return b; if (m === 'AESV3') return aes(key, b); const a = m === 'AESV2', k = md5(cat(key, Uint8Array.of(n & 255, (n >> 8) & 255, (n >> 16) & 255, g & 255, (g >> 8) & 255), a ? bin('sAlT') : new Uint8Array(0))).slice(0, Math.min(16, key.length + 5)); return a ? aes(k, b) : rc4(k, b); };
  return { str: (s, n, g) => txt(run(ss, bin(s), n, g)), data: (b, n, g) => run(sm, b, n, g) };
}
