// Genera los iconos PNG de la app (herramienta de desarrollo; los PNG ya están en icons/).
//   node tools/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const BG = [0x3b, 0x5b, 0xdb];
const FG = [255, 255, 255];

const inRect = (x, y, x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
function inRound(x, y, x0, y0, x1, y1, r) {
  if (!inRect(x, y, x0, y0, x1, y1)) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

// Letra "P" en coordenadas 0..1, escalada hacia el centro por `k`.
function inLetter(u, v, k) {
  const x = 0.5 + (u - 0.5) / k;
  const y = 0.5 + (v - 0.5) / k;
  const stem = inRect(x, y, 0.33, 0.24, 0.45, 0.77);
  const outer = inRound(x, y, 0.33, 0.24, 0.70, 0.58, 0.17);
  const inner = inRound(x, y, 0.45, 0.35, 0.585, 0.47, 0.065);
  return stem || (outer && !inner);
}

function render(size, { rounded, scale }) {
  const px = Buffer.alloc(size * size * 4);
  const S = 3;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let bg = 0, fg = 0;
      for (let sj = 0; sj < S; sj++) for (let si = 0; si < S; si++) {
        const u = (i + (si + 0.5) / S) / size;
        const v = (j + (sj + 0.5) / S) / size;
        if (!rounded || inRound(u, v, 0, 0, 1, 1, 0.22)) bg++;
        if (inLetter(u, v, scale)) fg++;
      }
      const n = S * S;
      const o = (j * size + i) * 4;
      const a = bg / n;
      const f = fg / n;
      for (let c = 0; c < 3; c++) px[o + c] = Math.round(BG[c] * (1 - f) + FG[c] * f);
      px[o + 3] = Math.round(255 * a);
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
out('icon-192.png', 192, { rounded: true, scale: 1 });
out('icon-512.png', 512, { rounded: true, scale: 1 });
out('icon-maskable-512.png', 512, { rounded: false, scale: 0.78 }); // zona segura para máscaras
out('apple-touch-icon.png', 180, { rounded: false, scale: 0.9 });  // iOS aplica sus propias esquinas
console.log('Iconos generados en icons/');
