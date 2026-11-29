// Genera los iconos PNG de la app (herramienta de desarrollo; los PNG ya están en icons/).
//   node tools/make-icons.mjs
// Marca: globo de conversación color crema con una «ł» sobre fondo verde petróleo (misma geometría que
// logoMark() en js/ui/dom.js: rejilla de 64 unidades).
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const PETROL = [0x0f, 0x5a, 0x61];
const CREAM = [0xfa, 0xf6, 0xee];

const inRect = (x, y, x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
function inRound(x, y, x0, y0, x1, y1, r) {
  if (!inRect(x, y, x0, y0, x1, y1)) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function distToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax; const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
function inTriangle(x, y, [ax, ay], [bx, by], [cx, cy]) {
  const d = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
  const d1 = d(x, y, ax, ay, bx, by); const d2 = d(x, y, bx, by, cx, cy); const d3 = d(x, y, cx, cy, ax, ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

// Rejilla de 64: cuerpo del globo + cola, y la ł (palo vertical + barra en diagonal), trazo de 5.
const inBubble = (x, y) => inRound(x, y, 6, 8, 58, 48, 10) || inTriangle(x, y, [30, 48], [17, 59], [17, 48]);
// «ł»: palo alto y una barra corta en diagonal (de abajo-izquierda a arriba-derecha) que lo cruza
const inEll = (x, y) => distToSegment(x, y, 33, 16.5, 33, 42) <= 2.7 || distToSegment(x, y, 27, 36, 39, 29) <= 2.2;

/** `scale`: fracción del lienzo que ocupa la rejilla de 64. */
function render(size, { rounded, scale }) {
  const px = Buffer.alloc(size * size * 4);
  const S = 3;
  const n = S * S;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let alpha = 0; let r = 0; let g = 0; let b = 0;
      for (let sj = 0; sj < S; sj++) for (let si = 0; si < S; si++) {
        const u = (i + (si + 0.5) / S) / size;
        const v = (j + (sj + 0.5) / S) / size;
        if (rounded && !inRound(u, v, 0, 0, 1, 1, 0.22)) continue;
        const gx = ((u - 0.5) / scale) * 64 + 32;
        const gy = ((v - 0.5) / scale) * 64 + 33.5;
        const color = inEll(gx, gy) ? PETROL : inBubble(gx, gy) ? CREAM : PETROL;
        alpha += 1; r += color[0]; g += color[1]; b += color[2];
      }
      const o = (j * size + i) * 4;
      if (alpha) { px[o] = Math.round(r / alpha); px[o + 1] = Math.round(g / alpha); px[o + 2] = Math.round(b / alpha); }
      px[o + 3] = Math.round((255 * alpha) / n);
    }
  }
  return px;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, opts) {
  const raw = render(size, opts);
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    rows[y * (size * 4 + 1)] = 0;
    raw.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(new URL('../icons/', import.meta.url), { recursive: true });
const out = (name, size, opts) => writeFileSync(new URL(`../icons/${name}`, import.meta.url), png(size, opts));
out('icon-192.png', 192, { rounded: true, scale: 0.7 });
out('icon-512.png', 512, { rounded: true, scale: 0.7 });
out('icon-maskable-512.png', 512, { rounded: false, scale: 0.56 }); // zona segura para máscaras
out('apple-touch-icon.png', 180, { rounded: false, scale: 0.7 });  // iOS aplica sus propias esquinas
console.log('Iconos generados en icons/');
