// Bakes the sculpted characters to web/assets/people/*.bin.gz.
//   node tools/characters/bake.mjs [name...]     (all: make people)
// Format (little endian): u32 header length, JSON header, then per mesh
//   position u16x3 (quantised to the bounds), normal i8x4, colour u8x4 (sRGB,
//   a = ambient occlusion), surface u8x4 (rough, metal, bump kind, spare),
//   weights: heads morph u8x4 (jaw, brow), bodies bone u8x4 + weight u8x4,
//   index u32 (delta coded: compresses well).
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { FIGURES, PEOPLE } from './people.mjs';
import { SURF, sculptHead } from './head.mjs';
import { BONES, sculptBody } from './body.mjs';
import { clamp, surfaceNets } from './sdf.mjs';

const out = fileURLToPath(new URL('../../web/assets/people/', import.meta.url));
mkdirSync(out, { recursive: true });

const FACE = [[-0.55, 0.55, 0.026], [-0.86, 0.32, 0.022], [0.5, 1.02, 0.026]];
function mesh(s, lo, hi, h, eps, bands) {
  const { pos, idx } = surfaceNets(s.f, lo, hi, h, bands), n = pos.length / 3;
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pos.length; i++) { min[i % 3] = Math.min(min[i % 3], pos[i]); max[i % 3] = Math.max(max[i % 3], pos[i]); }
  const q = new Uint16Array(n * 3), nor = new Int8Array(n * 4), col = new Uint8Array(n * 4), srf = new Uint8Array(n * 4), wa = new Uint8Array(n * 4), wb = s.skin ? new Uint8Array(n * 4) : null;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], f = s.f;
    let gx = f(x + eps, y, z) - f(x - eps, y, z), gy = f(x, y + eps, z) - f(x, y - eps, z), gz = f(x, y, z + eps) - f(x, y, z - eps);
    const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
    let ao = 0, sc = 1, tot = 0;
    for (const t of [0.03, 0.08, 0.18, 0.38]) { const e = t * (s.skin ? 2.5 : 1); ao += sc * clamp(f(x + gx * e, y + gy * e, z + gz * e) / e, 0, 1); tot += sc; sc *= 0.8; }
    ao = clamp(ao / tot, 0, 1);
    const [c, m, rough, metal] = s.shade(x, y, z, ao);
    for (let a = 0; a < 3; a++) q[i * 3 + a] = Math.round((pos[i * 3 + a] - min[a]) / (max[a] - min[a]) * 65535);
    nor.set([gx * 127, gy * 127, gz * 127, 0], i * 4);
    col.set([...c.map((v) => clamp(v, 0, 1) * 255), ao * 255], i * 4);
    srf.set([(rough ?? SURF[m][0]) * 255, (metal ?? SURF[m][1]) * 255, SURF[m][2], 0], i * 4);
    if (s.skin) s.skin(x, y, z).forEach(([b, w], j) => { wa[i * 4 + j] = b; wb[i * 4 + j] = Math.round(w * 255); });
    else { const [j, b, l] = s.morph(x, y, z); wa.set([j * 255, b * 255, l * 255, 0], i * 4); }
  }
  const di = new Int32Array(idx.length); let prev = 0;
  for (let i = 0; i < idx.length; i++) { di[i] = idx[i] - prev; prev = idx[i]; }
  return { info: { verts: n, index: idx.length, min, max, skinned: !!s.skin }, bufs: [q, nor, col, srf, wa, wb, di].filter(Boolean) };
}
function save(name, meshes, extra) {
  const header = Buffer.from(JSON.stringify({ meshes: meshes.map((m) => m.info), ...extra }).padEnd(1));
  const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4, 32)]);
  const h = pad(header), len = Buffer.alloc(4); len.writeUInt32LE(h.length);
  const bin = Buffer.concat([len, h, ...meshes.flatMap((m) => m.bufs.map((b) => pad(Buffer.from(b.buffer, b.byteOffset, b.byteLength))))]);
  const gz = gzipSync(bin, { level: 9 });
  writeFileSync(out + name + '.bin.gz', gz);
  console.log(name, meshes.map((m) => m.info.verts + 'v').join(' + '), (gz.length / 1024).toFixed(0) + ' KB');
}
const want = process.argv.slice(2);
for (const [name, p] of Object.entries(PEOPLE)) {
  if (want.length && !want.includes(name)) continue;
  const s = sculptHead(p);
  save(name, [mesh(s, [-1.25, -1.62, -1.45], [1.25, 1.6, 1.62], 0.04, 0.012, FACE), mesh(s, [-2.9, -5, -1.7], [2.9, -1.6, 1.7], 0.056, 0.02, [[-1.1, 1.1, 0.037], [-3.6, -1.6, 0.037], [0.2, 1.5, 0.037]]), mesh(s, [-1.25, -1.62, -1.45], [1.25, 1.6, 1.62], 0.1, 0.03)],
    { eye: p.eye, skin: p.skin, female: !!p.female, goggles: p.goggles === 'up', side: p.side });
}
for (const [name, p] of Object.entries(FIGURES)) {
  if (want.length && !want.includes(name)) continue;
  save(name, [mesh(sculptBody(p), [-4.3, -0.2, -2.4], [4.3, 15.4, 2.2], 0.13, 0.05)], { bones: BONES });
}
