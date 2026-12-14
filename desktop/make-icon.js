// 256x256 uygulama simgesini (silindir + kırmızı mermi) saf Node ile PNG olarak üretir.
const fs = require('fs');
const zlib = require('zlib');

const S = 256, SS = 4; // 4x4 örnekleme ile yumuşak kenarlar
const C = S / 2;
const holes = Array.from({ length: 6 }, (_, k) => {
  const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
  return { x: C + Math.cos(a) * 64, y: C + Math.sin(a) * 64, live: k === 0 };
});

function colorAt(x, y) {
  // yuvarlatılmış kare arka plan
  const r = 44, m = 6;
  const qx = Math.max(m + r - x, 0, x - (S - m - r)), qy = Math.max(m + r - y, 0, y - (S - m - r));
  if (qx * qx + qy * qy > r * r) return null;
  const d = Math.hypot(x - C, y - C);
  let col = [26, 18, 12];
  if (d < 112) col = [70, 70, 76];          // silindir dış halka
  if (d < 104) col = [52, 52, 58];          // silindir yüzü
  for (const h of holes) {
    const hd = Math.hypot(x - h.x, y - h.y);
    if (hd < 27) col = h.live ? [255, 90, 78] : [120, 120, 126];
    if (hd < 23) col = h.live ? [200, 36, 30] : [12, 12, 13];
  }
  if (d < 20) col = [110, 110, 116];
  if (d < 15) col = [22, 22, 24];
  return col;
}

const raw = Buffer.alloc(S * (S * 4 + 1));
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0;
  for (let x = 0; x < S; x++) {
    let rr = 0, gg = 0, bb = 0, aa = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const c = colorAt(x + (sx + .5) / SS, y + (sy + .5) / SS);
      if (c) { rr += c[0]; gg += c[1]; bb += c[2]; aa++; }
    }
    const o = y * (S * 4 + 1) + 1 + x * 4;
    raw[o] = aa ? rr / aa : 0; raw[o + 1] = aa ? gg / aa : 0; raw[o + 2] = aa ? bb / aa : 0;
    raw[o + 3] = Math.round((aa / (SS * SS)) * 255);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync(__dirname + '/icon.png', png);
console.log('icon.png yazıldı');
