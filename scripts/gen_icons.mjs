// Convierte los iconos de Lucide (ISC) que usa la app en trazos SVG compactos: sirven para la interfaz y para dibujar sobre el mapa.
import fs from 'node:fs';
const MAP = {
  back: 'arrow-left', close: 'x', more: 'ellipsis-vertical', plus: 'plus', minus: 'minus', check: 'check', right: 'chevron-right', down: 'chevron-down', menu: 'menu',
  open: 'folder-open', map: 'map', pin: 'map-pin', pinplus: 'map-pin-plus', ruler: 'ruler', area: 'land-plot', track: 'footprints', nav: 'navigation', list: 'list', layers: 'layers', locate: 'locate', locatefix: 'locate-fixed',
  compass: 'compass', convert: 'arrow-left-right', swap: 'arrow-up-down', settings: 'settings', share: 'share-2', download: 'download', upload: 'upload', trash: 'trash-2', edit: 'pencil', camera: 'camera', image: 'image', copy: 'copy', paste: 'clipboard-paste',
  undo: 'undo-2', play: 'play', pause: 'pause', stop: 'square', record: 'circle-dot', eye: 'eye', eyeoff: 'eye-off', search: 'search', info: 'info', warn: 'triangle-alert', sun: 'sun', moon: 'moon', lock: 'lock', unlock: 'lock-open', target: 'crosshair', backup: 'archive', restore: 'archive-restore',
  flag: 'flag', mountain: 'mountain', pick: 'pickaxe', drop: 'droplet', sample: 'test-tube-diagonal', stake: 'signpost', house: 'house', leaf: 'leaf', bolt: 'construction', fossil: 'gem', plane: 'move-diagonal-2', phone: 'smartphone', refresh: 'refresh-cw', file: 'file-text', star: 'star', average: 'crosshair', save: 'save', help: 'circle-question-mark', fit: 'maximize', timer: 'timer', hand: 'hand', apple: 'apple', wifi: 'wifi-off', shield: 'shield-check', rot: 'rotate-cw', tap: 'pointer',
};
const num = (s) => parseFloat(s), out = {};
for (const [k, n] of Object.entries(MAP)) {
  const f = `node_modules/lucide-static/icons/${n}.svg`; if (!fs.existsSync(f)) { console.log('falta', k, n); continue; }
  const s = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, ''); const d = [];
  for (const m of s.matchAll(/<(path|circle|line|rect|polyline|polygon|ellipse)\b([^>]*)\/?>/g)) {
    const a = Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map((q) => [q[1], q[2]])), g = (x) => num(a[x] || 0);
    if (m[1] === 'path') d.push(a.d.trim().replace(/^m\s*([-+]?(?:\d+\.?\d*|\.\d+))[\s,]*([-+]?(?:\d+\.?\d*|\.\d+))\s*(.?)/, (_, x, y, n) => `M${x} ${y}${/[-+.\d]/.test(n) ? 'l' : ''}${n}`));
    else if (m[1] === 'circle') d.push(`M${g('cx') - g('r')} ${g('cy')}a${a.r} ${a.r} 0 1 0 ${2 * g('r')} 0a${a.r} ${a.r} 0 1 0 ${-2 * g('r')} 0`);
    else if (m[1] === 'line') d.push(`M${a.x1} ${a.y1}L${a.x2} ${a.y2}`);
    else if (m[1] === 'rect') { const r = Math.min(g('rx') || g('ry'), g('width') / 2, g('height') / 2), w = g('width'), h = g('height'); d.push(r ? `M${g('x') + r} ${g('y')}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z` : `M${a.x} ${a.y}h${w}v${h}h${-w}z`); }
    else if (m[1] === 'polyline' || m[1] === 'polygon') d.push('M' + a.points.trim().split(/\s+/).join('L') + (m[1] === 'polygon' ? 'z' : ''));
  }
  out[k] = d.join('');
}
out.needle = 'M12 2.5L17.5 21L12 17L6.5 21z'; // propio: aguja que apunta arriba
fs.writeFileSync('src/app/icons.js', `// Generado por scripts/gen_icons.mjs a partir de Lucide (licencia ISC).\nexport default ${JSON.stringify(out, null, 0).replace(/","/g, '",\n"')};\n`);
console.log(Object.keys(out).length, 'iconos');
