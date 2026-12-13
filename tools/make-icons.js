// Draws the app icon (same design as icon.svg) into the PNG sizes a PWA needs.
// Run: node tools/make-icons.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PURPLE = [91, 43, 214];
const WHITE = [255, 255, 255];
const PINK = [240, 115, 143];

// Colour at a point of the 64x64 design, or null for transparent.
function sample(x, y, { rounded, scale }) {
  if (rounded) {
    const dx = Math.max(16 - x, x - 48, 0);
    const dy = Math.max(16 - y, y - 48, 0);
    if (Math.hypot(dx, dy) > 16) return null;
  }
  // Undo the capsule's scale and 45 degree rotation.
  const a = -Math.PI / 4;
  const px = (x - 32) / scale;
  const py = (y - 32) / scale;
  const u = px * Math.cos(a) - py * Math.sin(a);
  const v = px * Math.sin(a) + py * Math.cos(a);
  const inCapsule = Math.hypot(u, Math.max(Math.abs(v) - 12, 0)) <= 10;
  if (!inCapsule) return PURPLE;
  return v > 0 ? PINK : WHITE;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  let c = 0xffffffff;
  for (const byte of body) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

function png(size, options) {
  const N = 4; // supersampling for smooth edges
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      let hits = 0;
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const colour = sample(((x + (i + 0.5) / N) * 64) / size, ((y + (j + 0.5) / N) * 64) / size, options);
          if (!colour) continue;
          hits++;
          colour.forEach((value, k) => { sum[k] += value; });
        }
      }
      const at = y * (size * 4 + 1) + 1 + x * 4;
      for (let k = 0; k < 3; k++) raw[at + k] = hits ? Math.round(sum[k] / hits) : 0;
      raw[at + 3] = Math.round((hits / (N * N)) * 255);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = path.join(__dirname, '..', 'icons');
fs.mkdirSync(out, { recursive: true });
const icons = {
  'icon-192.png': [192, { rounded: true, scale: 1 }],
  'icon-512.png': [512, { rounded: true, scale: 1 }],
  // Full bleed, artwork inside the safe zone: the OS applies its own mask.
  'maskable-512.png': [512, { rounded: false, scale: 0.85 }],
  'apple-touch-icon.png': [180, { rounded: false, scale: 1 }],
};
for (const [name, [size, options]] of Object.entries(icons)) {
  fs.writeFileSync(path.join(out, name), png(size, options));
  console.log(name);
}
