// Lector mínimo de la estructura de un PDF. Solo busca lo necesario para la
// georreferenciación (páginas, /VP, /Measure, /LGIDict), sin cargar una librería completa.
// Soporta tablas xref clásicas, flujos xref y objetos comprimidos (ArcGIS Pro, QGIS, GDAL, ArcMap).
import { unzlibSync, inflateSync } from 'fflate';
import { decryptor } from './pdfcrypt.js';

export class Name { constructor(n) { this.name = n; } }
export class Ref { constructor(n, g) { this.n = n; this.g = g; } }
export class Stream { constructor(dict, start) { this.dict = dict; this.start = start; } }
const EOF = Symbol('eof');
class Keyword { constructor(k) { this.k = k; } }

const isWs = (c) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const isDelim = (c) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
const isDigit = (c) => c >= 48 && c <= 57;

export class Lexer {
  constructor(bytes, pos = 0) { this.b = bytes; this.p = pos; this.depth = 0; }
  skip() {
    const b = this.b;
    for (;;) {
      const c = b[this.p];
      if (c === undefined) return;
      if (isWs(c)) { this.p++; continue; }
      if (c === 37) { while (this.p < b.length && b[this.p] !== 10 && b[this.p] !== 13) this.p++; continue; }
      return;
    }
  }
  parse() {
    this.skip();
    const b = this.b, c = b[this.p];
    if (c === undefined) return EOF;
    if (c === 47) return this.name();
    if (c === 40) return this.str();
    if (c === 60) return b[this.p + 1] === 60 ? this.dict() : this.hex();
    if (c === 91) return this.arr();
    if (c === 93 || c === 62 || c === 41 || c === 123 || c === 125) { this.p++; if (c === 62 && b[this.p] === 62) this.p++; return new Keyword(String.fromCharCode(c)); }
    if (isDigit(c) || c === 43 || c === 45 || c === 46) return this.num();
    let s = '';
    while (this.p < b.length && !isWs(b[this.p]) && !isDelim(b[this.p])) s += String.fromCharCode(b[this.p++]);
    if (s === '') { this.p++; return new Keyword('?'); }
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (s === 'null') return null;
    return new Keyword(s);
  }
  rawNum() {
    const b = this.b; let s = '';
    while (this.p < b.length) {
      const c = b[this.p];
      if (isDigit(c) || c === 43 || c === 45 || c === 46 || c === 101 || c === 69) { s += String.fromCharCode(c); this.p++; } else break;
    }
    const v = parseFloat(s);
    return Number.isFinite(v) ? v : 0;
  }
  num() {
    const v = this.rawNum();
    if (!Number.isInteger(v) || v < 0) return v;
    // ¿referencia «n g R»?
    const save = this.p;
    this.skip();
    if (isDigit(this.b[this.p])) {
      const g = this.rawNum();
      this.skip();
      if (Number.isInteger(g) && this.b[this.p] === 82) {
        const nx = this.b[this.p + 1];
        if (nx === undefined || isWs(nx) || isDelim(nx)) { this.p++; return new Ref(v, g); }
      }
    }
    this.p = save;
    return v;
  }
  name() {
    const b = this.b; this.p++; let s = '';
    while (this.p < b.length && !isWs(b[this.p]) && !isDelim(b[this.p])) {
      let c = b[this.p++];
      if (c === 35) {
        const h = parseInt(String.fromCharCode(b[this.p], b[this.p + 1]), 16);
        if (Number.isFinite(h)) { c = h; this.p += 2; }
      }
      s += String.fromCharCode(c);
    }
    return new Name(s);
  }
  str() {
    const b = this.b; this.p++; let s = '', lvl = 1;
    while (this.p < b.length) {
      let c = b[this.p++];
      if (c === 92) {
        c = b[this.p++];
        if (c === 110) s += '\n'; else if (c === 114) s += '\r'; else if (c === 116) s += '\t';
        else if (c === 98) s += '\b'; else if (c === 102) s += '\f';
        else if (c === 13) { if (b[this.p] === 10) this.p++; } else if (c === 10) { /* continuación */ }
        else if (c >= 48 && c <= 55) {
          let o = c - 48;
          for (let i = 0; i < 2 && b[this.p] >= 48 && b[this.p] <= 55; i++) o = o * 8 + b[this.p++] - 48;
          s += String.fromCharCode(o & 255);
        } else s += String.fromCharCode(c);
      } else if (c === 40) { lvl++; s += '('; } else if (c === 41) { if (--lvl === 0) break; s += ')'; } else s += String.fromCharCode(c);
    }
    return s;
  }
  hex() {
    const b = this.b; this.p++; let h = '';
    while (this.p < b.length && b[this.p] !== 62) { const c = b[this.p++]; if (!isWs(c)) h += String.fromCharCode(c); }
    this.p++;
    if (h.length & 1) h += '0';
    let s = '';
    for (let i = 0; i < h.length; i += 2) s += String.fromCharCode(parseInt(h.substr(i, 2), 16) || 0);
    return s;
  }
  arr() {
    this.p++; const a = [];
    if (++this.depth > 200) throw new Error('PDF anidado en exceso');
    for (;;) {
      const v = this.parse();
      if (v === EOF) break;
      if (v instanceof Keyword) { if (v.k === ']') break; continue; }
      a.push(v);
    }
    this.depth--;
    return a;
  }
  dict() {
    this.p += 2; const d = Object.create(null);
    if (++this.depth > 200) throw new Error('PDF anidado en exceso');
    for (;;) {
      const k = this.parse();
      if (k === EOF) break;
      if (k instanceof Keyword) { if (k.k === '>') break; continue; }
      if (!(k instanceof Name)) continue;
      const v = this.parse();
      if (v === EOF) break;
      if (v instanceof Keyword) { if (v.k === '>') break; continue; }
      d[k.name] = v;
    }
    this.depth--;
    return d;
  }
}

const ascii = (b, p, s) => { for (let i = 0; i < s.length; i++) if (b[p + i] !== s.charCodeAt(i)) return false; return true; };
const isDict = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Name) && !(v instanceof Ref) && !(v instanceof Stream);

export class PdfFile {
  constructor(bytes, password = '') {
    this.pw = password; this.crypt = null; this.locked = false; this.b = bytes; this.x = new Map(); this.cache = new Map(); this.objStm = new Map(); this.trailer = null; this.rebuilt = false;
    this.base = 0;
    for (let i = 0; i < Math.min(1024, bytes.length - 5); i++) if (ascii(bytes, i, '%PDF-')) { this.base = i; break; }
    if (!ascii(bytes, this.base, '%PDF-')) throw new Error('El archivo no es un PDF');
    try { this.loadXref(); this.unlock(); } catch (e) { this.trailer = null; }
    if (!this.trailer || !this.root()) this.rebuild();
    this.encrypted = !!(this.trailer && this.trailer.Encrypt);
  }
  root() {
    try { const r = this.get(this.trailer?.Root); return isDict(r) && this.get(r.Pages) ? r : null; } catch { return null; }
  }
  loadXref() {
    const b = this.b; let p = -1;
    for (let i = b.length - 9; i >= Math.max(0, b.length - 65536); i--) if (b[i] === 115 && ascii(b, i, 'startxref')) { p = i; break; }
    if (p < 0) throw new Error('sin startxref');
    const lx = new Lexer(b, p + 9);
    let off = lx.parse();
    const seen = new Set();
    const queue = [off];
    while (queue.length) {
      off = queue.shift();
      if (!Number.isInteger(off) || seen.has(off)) continue;
      seen.add(off);
      const t = this.xrefAt(off + this.base) || this.xrefAt(off);
      if (!t) throw new Error('xref ilegible');
      if (!this.trailer) this.trailer = t;
      if (t.XRefStm !== undefined) queue.push(t.XRefStm);
      if (t.Prev !== undefined) queue.push(t.Prev instanceof Ref ? t.Prev.n : t.Prev);
    }
  }
  xrefAt(pos) {
    const b = this.b;
    if (pos < 0 || pos >= b.length) return null;
    const lx = new Lexer(b, pos); lx.skip();
    if (ascii(b, lx.p, 'xref')) {
      lx.p += 4;
      for (;;) {
        lx.skip();
        if (ascii(b, lx.p, 'trailer')) { lx.p += 7; const t = lx.parse(); return isDict(t) ? t : null; }
        if (!isDigit(b[lx.p])) return null;
        let first = lx.rawNum(); lx.skip(); const n = lx.rawNum();
        for (let i = 0; i < n; i++) {
          lx.skip(); const o = lx.rawNum(); lx.skip(); const g = lx.rawNum(); lx.skip();
          const f = b[lx.p++];
          if (f === 110 && o > 0 && !this.x.has(first + i)) this.x.set(first + i, { o: o + this.base, g });
          else if (f === 102 && !this.x.has(first + i)) this.x.set(first + i, null);
        }
      }
    }
    const o = this.objAt(lx.p);
    if (!o || !(o.v instanceof Stream)) return null;
    const d = o.v.dict;
    if (!(d.Type instanceof Name) || d.Type.name !== 'XRef') return null;
    const data = this.streamData(o.v);
    const W = d.W, idx = d.Index || [0, d.Size];
    const rl = W[0] + W[1] + W[2]; let q = 0;
    const rd = (n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + data[q++]; return v; };
    for (let s = 0; s < idx.length; s += 2) {
      for (let i = 0; i < idx[s + 1] && q + rl <= data.length; i++) {
        const t = W[0] ? rd(W[0]) : 1, a = rd(W[1]), c = rd(W[2]), num = idx[s] + i;
        if (this.x.has(num)) continue;
        if (t === 1) this.x.set(num, { o: a + this.base, g: c });
        else if (t === 2) this.x.set(num, { stm: a, i: c });
        else this.x.set(num, null);
      }
    }
    return d;
  }
  // Recorre todo el archivo buscando «n g obj» cuando la tabla xref está dañada.
  rebuild() {
    this.rebuilt = true; this.x = new Map(); this.cache = new Map(); this.objStm = new Map();
    const b = this.b; let trailer = this.trailer; let xr = null;
    for (let i = 3; i < b.length - 3; i++) {
      if (b[i] === 111 && b[i + 1] === 98 && b[i + 2] === 106 && (isWs(b[i - 1]) || isDigit(b[i - 1])) && !(b[i - 3] === 101 && b[i - 2] === 110 && b[i - 1] === 100)) {
        let p = i - 1; while (isWs(b[p])) p--; let e = p; while (isDigit(b[p])) p--;
        if (e === p) continue;
        const g = parseInt(String.fromCharCode(...b.subarray(p + 1, e + 1)), 10);
        while (isWs(b[p])) p--; e = p; while (isDigit(b[p])) p--;
        if (e === p) continue;
        const n = parseInt(String.fromCharCode(...b.subarray(p + 1, e + 1)), 10);
        this.x.set(n, { o: p + 1, g });
      } else if (b[i] === 116 && ascii(b, i, 'trailer')) {
        try { const t = new Lexer(b, i + 7).parse(); if (isDict(t) && t.Root) trailer = t; } catch { /* siguiente */ }
      }
    }
    if (!trailer) for (const e of this.x.values()) { const o = e && this.objAt(e.o); if (o && o.v instanceof Stream && o.v.dict.Type instanceof Name && o.v.dict.Type.name === 'XRef' && o.v.dict.Root) xr = o.v.dict; }
    this.trailer = trailer || xr; this.unlock();
    for (const [n, e] of [...this.x]) {
      const o = this.objAt(e.o);
      if (!o || !(o.v instanceof Stream)) continue;
      const ty = o.v.dict.Type instanceof Name ? o.v.dict.Type.name : '';
      if (ty === 'XRef' && o.v.dict.Root) xr = o.v.dict;
      if (ty === 'ObjStm') { try { for (const [k] of this.stm(n)) if (!this.x.has(k.num)) this.x.set(k.num, { stm: n, i: k.i }); } catch { /* cifrado o dañado */ } }
    }
    this.trailer = trailer || xr;
    if (!this.trailer || !this.root()) {
      for (const n of this.x.keys()) { const v = this.get(new Ref(n, 0)); if (isDict(v) && v.Type instanceof Name && v.Type.name === 'Catalog') { this.trailer = { ...(this.trailer || {}), Root: new Ref(n, 0) }; break; } }
    }
  }
  // Prepara el descifrado si el PDF está protegido.
  unlock() {
    this.crypt = null; this.encN = -1; this.locked = false; const e = this.trailer?.Encrypt; if (!e) return; if (e instanceof Ref) this.encN = e.n;
    const g = (v) => { v = this.get(v); return v instanceof Name ? v.name : v; }, d = this.get(e); if (!isDict(d)) return; const o = {}; for (const k in d) o[k] = g(d[k]);
    if (isDict(o.CF)) { const cf = {}; for (const k in o.CF) { const c = this.get(o.CF[k]); cf[k] = isDict(c) ? g(c.CFM) : 'None'; } o.CF = cf; }
    const id = this.get(this.trailer.ID); try { this.crypt = decryptor(o, Array.isArray(id) ? this.get(id[0]) : '', this.pw); } catch { this.crypt = null; } this.locked = !this.crypt; this.cache.clear(); this.objStm.clear();
  }
  plain(v, n, g) {
    if (typeof v === 'string') return this.crypt.str(v, n, g); if (Array.isArray(v)) return v.map((q) => this.plain(q, n, g)); if (v instanceof Stream) { v.dict = this.plain(v.dict, n, g); v.n = n; v.g = g; return v; }
    if (isDict(v)) { const o = Object.create(null); for (const k in v) o[k] = this.plain(v[k], n, g); return o; } return v;
  }
  objAt(pos) {
    const lx = new Lexer(this.b, pos);
    const n = lx.rawNum(); lx.skip(); const g = lx.rawNum(); lx.skip();
    if (!ascii(this.b, lx.p, 'obj')) return null;
    lx.p += 3;
    let v = lx.parse();
    if (v instanceof Keyword || v === EOF) v = null;
    if (isDict(v)) {
      lx.skip();
      if (ascii(this.b, lx.p, 'stream')) {
        let s = lx.p + 6; if (this.b[s] === 13) s++; if (this.b[s] === 10) s++;
        v = new Stream(v, s);
      }
    }
    return { n, g, v };
  }
  streamData(st) {
    let len = this.get(st.dict.Length);
    if (!Number.isInteger(len) || len < 0 || st.start + len > this.b.length) {
      let e = st.start; while (e < this.b.length && !(this.b[e] === 101 && ascii(this.b, e, 'endstream'))) e++;
      len = e - st.start;
    }
    let data = this.b.subarray(st.start, st.start + len);
    if (this.crypt && st.n !== undefined && !(st.dict.Type instanceof Name && st.dict.Type.name === 'XRef')) data = this.crypt.data(data, st.n, st.g);
    let f = this.get(st.dict.Filter), pr = this.get(st.dict.DecodeParms);
    f = f === undefined || f === null ? [] : Array.isArray(f) ? f : [f];
    pr = Array.isArray(pr) ? pr : [pr];
    f.forEach((fl, i) => {
      const nm = this.get(fl)?.name;
      if (nm === 'FlateDecode' || nm === 'Fl') {
        try { data = unzlibSync(data); } catch { data = inflateSync(data.subarray(2)); }
        const d = this.get(pr[i]);
        if (d && d.Predictor >= 10) data = unPredict(data, d.Columns || 1, (d.Colors || 1) * (d.BitsPerComponent || 8) / 8);
      } else throw new Error('Filtro no soportado: ' + nm);
    });
    return data;
  }
  stm(num) {
    if (this.objStm.has(num)) return this.objStm.get(num);
    const st = this.get(new Ref(num, 0));
    if (!(st instanceof Stream)) throw new Error('ObjStm ilegible');
    const data = this.streamData(st); const lx = new Lexer(data); const heads = [];
    for (let i = 0; i < st.dict.N; i++) { lx.skip(); const n = lx.rawNum(); lx.skip(); heads.push([n, lx.rawNum()]); }
    const first = this.get(st.dict.First);
    const out = heads.map(([n, o], i) => [{ num: n, i }, () => { const v = new Lexer(data, first + o).parse(); return v instanceof Keyword || v === EOF ? null : v; }]);
    this.objStm.set(num, out);
    return out;
  }
  get(v) {
    let guard = 0;
    while (v instanceof Ref) {
      if (++guard > 20) return null;
      if (this.cache.has(v.n)) { v = this.cache.get(v.n); continue; }
      const e = this.x.get(v.n); let r = null;
      if (e && e.o !== undefined) { const o = this.objAt(e.o); if (o && o.n === v.n) r = this.crypt && v.n !== this.encN ? this.plain(o.v, o.n, o.g) : o.v; else if (!this.rebuilt) throw new Error('xref desfasada'); }
      else if (e && e.stm !== undefined) { const s = this.stm(e.stm); const h = s[e.i] && s[e.i][0].num === v.n ? s[e.i] : s.find((q) => q[0].num === v.n); r = h ? h[1]() : null; }
      this.cache.set(v.n, r); v = r;
    }
    return v;
  }
  pages(max = 400) {
    const out = []; const seen = new Set();
    const walk = (ref, inh) => {
      if (out.length >= max) return;
      if (ref instanceof Ref) { if (seen.has(ref.n)) return; seen.add(ref.n); }
      const d = this.get(ref); if (!isDict(d)) return;
      const cur = { ...inh };
      for (const k of ['MediaBox', 'CropBox', 'Rotate']) if (d[k] !== undefined) cur[k] = this.get(d[k]);
      const kids = this.get(d.Kids);
      if (Array.isArray(kids)) kids.forEach((k) => walk(k, cur)); else out.push({ dict: d, ...cur });
    };
    const r = this.root(); if (r) walk(r.Pages, {});
    return out;
  }
}

function unPredict(d, cols, bpp) {
  const row = Math.ceil(cols * bpp), n = Math.floor(d.length / (row + 1)), out = new Uint8Array(n * row);
  const step = Math.max(1, Math.floor(bpp));
  for (let r = 0; r < n; r++) {
    const f = d[r * (row + 1)];
    for (let i = 0; i < row; i++) {
      const x = d[r * (row + 1) + 1 + i];
      const a = i >= step ? out[r * row + i - step] : 0, b = r ? out[(r - 1) * row + i] : 0, c = r && i >= step ? out[(r - 1) * row + i - step] : 0;
      let v = x;
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[r * row + i] = v;
    }
  }
  return out;
}

// Texto de una cadena PDF (UTF-16BE con BOM o Latin-1/UTF-8).
export function pdfText(s) {
  if (typeof s !== 'string') return s instanceof Name ? s.name : '';
  if (s.charCodeAt(0) === 254 && s.charCodeAt(1) === 255) { let o = ''; for (let i = 2; i + 1 < s.length; i += 2) o += String.fromCharCode(s.charCodeAt(i) * 256 + s.charCodeAt(i + 1)); return o; }
  if (s.charCodeAt(0) === 255 && s.charCodeAt(1) === 254) { let o = ''; for (let i = 2; i + 1 < s.length; i += 2) o += String.fromCharCode(s.charCodeAt(i + 1) * 256 + s.charCodeAt(i)); return o; }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0) & 255)); } catch { return s; }
}
export { isDict };
