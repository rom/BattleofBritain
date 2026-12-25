// Sculpts full figures (neck to boots) in an A-pose, feet at y = 0,
// 1 = 10 cm, looking along +z, with bones for skinning.
import { box, capsule, ellipsoid, fbm, len, noise, smax, smin, sphere, ss } from './sdf.mjs';
import { M } from './head.mjs';

// name, parent, joint position (for x > 0; mirrored bones end in L/R)
export const BONES = [
  ['hips', -1, 0, 9.4, 0], ['spine', 0, 0, 10.6, 0], ['chest', 1, 0, 12.2, 0], ['head', 2, 0, 15.0, -0.1],
  ['armL', 2, 1.9, 14.05, -0.15], ['foreL', 4, 2.75, 11.45, -0.15], ['handL', 5, 3.45, 9.15, 0.05],
  ['armR', 2, -1.9, 14.05, -0.15], ['foreR', 7, -2.75, 11.45, -0.15], ['handR', 8, -3.45, 9.15, 0.05],
  ['thighL', 0, 0.95, 9.0, 0], ['shinL', 10, 1.05, 5.0, 0.05], ['footL', 11, 1.1, 0.95, -0.1],
  ['thighR', 0, -0.95, 9.0, 0], ['shinR', 13, -1.05, 5.0, 0.05], ['footR', 14, -1.1, 0.95, -0.1],
];
const SEG = { hips: [0, 8.8, 0, 0, 10.2, 0], spine: [0, 10.4, 0, 0, 11.8, 0], chest: [0, 12.2, 0, 0, 14.4, 0], head: [0, 15.2, 0, 0, 16.5, 0],
  arm: [1.9, 14.05, -0.15, 2.7, 11.7, -0.15], fore: [2.8, 11.2, -0.15, 3.4, 9.35, 0], hand: [3.5, 8.95, 0.05, 3.7, 8, 0.15],
  thigh: [0.95, 8.7, 0, 1.05, 5.3, 0.05], shin: [1.05, 4.7, 0.05, 1.1, 1.3, -0.1], foot: [1.1, 0.7, 0, 1.15, 0.35, 1.3] };

export function sculptBody(p) {
  const lw = p.side === 'lw', crew = p.kind === 'crew';
  const fold = (X, y, z, a) => a * fbm(X * 1.3, y * 1.2, z * 1.3) + a * 0.7 * Math.sin(y * 4.2 + X * 2.4 + 3 * noise(X * 0.7, y * 0.6, z));
  const parts = [];
  const legs = (X, y, z) => {
    const x = Math.abs(X);
    let d = capsule(x, y, z, 0.86, 8.9, -0.02, 1.02, 5.1, 0.08, 0.98, 0.68);
    d = smin(d, capsule(x, y, z, 1.02, 5.1, 0.05, 1.1, 1.6, -0.12, 0.68, 0.5), 0.3);
    return smin(d, ellipsoid(x, y, z, 0, 9.5, -0.05, 1.7, 1.15, 1.08), 0.4);
  };
  const torso = (X, y, z) => {
    const x = Math.abs(X);
    let d = ellipsoid(x, y, z, 0, 12.6, 0, 1.75, 2.2, 1.1);
    d = smin(d, ellipsoid(x, y, z, 0, 10.4, 0, 1.55, 1.3, 1.05), 0.7);
    return smin(d, capsule(x, y, z, 0.4, 14.2, -0.15, 1.75, 14.0, -0.15, 0.6, 0.66), 0.5);
  };
  const arms = (X, y, z) => {
    const x = Math.abs(X);
    const d = capsule(x, y, z, 1.85, 14.0, -0.15, 2.75, 11.45, -0.15, 0.72, 0.56);
    return smin(d, capsule(x, y, z, 2.75, 11.45, -0.15, 3.42, 9.35, 0.02, 0.56, 0.4), 0.25);
  };
  const hand = (X, y, z) => {
    const x = Math.abs(X);
    let d = ellipsoid(x, y, z, 3.52, 8.75, 0.1, 0.22, 0.46, 0.38);
    for (let i = 0; i < 4; i++) d = smin(d, capsule(x, y, z, 3.56, 8.45, -0.12 + i * 0.17, 3.52 - 0.04 * i, 7.78 + Math.abs(i - 1.4) * 0.06, -0.05 + i * 0.15, 0.1, 0.08), 0.08);
    return smin(d, capsule(x, y, z, 3.46, 8.9, 0.35, 3.36, 8.3, 0.62, 0.12, 0.09), 0.1);
  };
  const boot = (X, y, z) => {
    const x = Math.abs(X);
    let d = capsule(x, y, z, 1.1, 1.3, -0.12, 1.12, 0.55, -0.1, 0.52, 0.5);
    d = smin(d, capsule(x, y, z, 1.12, 0.45, 0, 1.2, 0.4, 1.35, 0.42, 0.42), 0.3);
    return Math.max(d, -y);
  };
  const cloth = p.cloth ?? (lw ? 0x7b8896 : 0x4a5a6c);
  parts.push([(X, y, z) => legs(X, y, z) + fold(X, y, z, 0.07), M.cloth, crew ? cloth : lw ? 0x837d62 : cloth]);
  if (crew) {
    parts.push([(X, y, z) => smin(torso(X, y, z), arms(X, y, z), 0.25) - 0.04 + fold(X, y, z, 0.06), M.cloth, cloth]);
    parts.push([(X, y, z) => Math.max(Math.abs(torso(X, y, z) - 0.08) - 0.07, Math.abs(y - 10.15) - 0.17), M.leather, 0x2e2013]);
    parts.push([(X, y, z) => Math.max(Math.abs(torso(X, y, z) - 0.04) - 0.07, Math.abs(Math.abs(X) - 0.85) - 0.42, Math.abs(y - 13) - 0.42), M.cloth, cloth * 0 + (lw ? 0x2e2c27 : 0x465362)]);
    parts.push([(X, y, z) => ellipsoid(Math.abs(X), y, z, 0, 14.75, -0.1, 0.72, 0.3, 0.72), M.cloth, cloth]);
  } else {
    const jacket = lw ? 0x2a2623 : 0x4e2f1c;
    parts.push([(X, y, z) => smin(Math.max(torso(X, y, z), 9.6 - y), arms(X, y, z), 0.25) - 0.16 + fold(X, y, z, 0.05), M.leather, jacket]);
    if (!lw) {
      parts.push([(X, y, z) => { const x = Math.abs(X); let d = smin(capsule(x, y, z, 0, 15.1, -0.85, 0.72, 14.9, -0.2, 0.3), capsule(x, y, z, 0.72, 14.9, -0.2, 0.5, 14, 0.85, 0.3, 0.24), 0.1);
        d = Math.min(d, Math.max(Math.abs((len(x / 1.6, z / 1.12, 0) - 1) * 1.12) - 0.24, Math.abs(y - 9.8) - 0.2));
        d = Math.min(d, capsule(x, y, z, 3.28, 9.75, 0, 3.38, 9.45, 0.02, 0.5));
        return d - 0.08 * noise(X * 7, y * 7, z * 7); }, M.fleece, 0xd9b98a]);
      parts.push([(X, y, z) => { const x = Math.abs(X); let d = capsule(x, y, z, 0.8, 14.8, -0.3, 0.76, 13.6, 0.86, 0.22, 0.36); d = smin(d, capsule(x, y, z, 0.76, 13.6, 0.88, 0.7, 11.6, 0.98, 0.36, 0.44), 0.25); return smin(d, capsule(x, y, z, 0, 14.95, -0.75, 0.75, 14.85, -0.35, 0.2), 0.15) + 0.03 * Math.sin(y * 6); }, M.web, 0xd8a527]);
    } else {
      parts.push([(X, y, z) => { const x = Math.abs(X); let d = 9; for (let i = 0; i < 6; i++) d = smin(d, capsule(x, y, z, 0.55, 13.7 - i * 0.42, 1.02, 1.3, 13.7 - i * 0.42, 0.72, 0.2), 0.05); return smin(d, capsule(x, y, z, 0.8, 14.7, -0.2, 0.95, 13.7, 0.85, 0.18), 0.08); }, M.web, 0xc79a2e]);
      parts.push([(X, y, z) => ellipsoid(Math.abs(X), y, z, 0, 14.75, -0.1, 0.78, 0.3, 0.76) + 0.03 * Math.sin(y * 14), M.knit, 0xd8d2c0]);
    }
    parts.push([(X, y, z) => { // parachute harness and seat pack
      const x = Math.abs(X), t = Math.abs(torso(X, y, z) - 0.2) - 0.06;
      return Math.min(Math.max(t, Math.abs(x - 1.3 + 0.07 * (y - 10)) - 0.13), Math.max(t, Math.abs(y - 10.3) - 0.13), box(X, y, z, 0, 8.6, -1.45, 1.25, 1.05, 0.42, 0.25)) ;
    }, M.web, 0x948a6a]);
    parts.push([(X, y, z) => Math.max(Math.abs(len(X, y - 10.9, 0) - 0.16) - 0.09, Math.abs(z - 1.3) - 0.1), M.metal, 0xb8bab4]);
    parts.push([(X, y, z) => { const x = Math.abs(X); return smin(boot(X, y, z) - 0.03, capsule(x, y, z, 1.1, 4.1, -0.05, 1.12, 1, -0.12, 0.76, 0.56), 0.2) + fold(X, y, z, 0.03); }, M.leather, lw ? 0x1d1a17 : 0x1c1815]);
    if (!lw) parts.push([(X, y, z) => capsule(Math.abs(X), y, z, 1.1, 4.25, -0.05, 1.1, 4.05, -0.05, 0.86) - 0.07 * noise(X * 7, y * 7, z * 7), M.fleece, 0xcdb48c]);
  }
  if (crew) parts.push([(X, y, z) => boot(X, y, z), M.leather, 0x17130f]);
  const gloves = !crew;
  parts.push([(X, y, z) => hand(X, y, z) - (gloves ? 0.05 : 0), gloves ? M.leather : M.skin, gloves ? (lw ? 0x2b231c : 0x6d4a2c) : 0xd9a180]);
  parts.push([(X, y, z) => capsule(X, y, z, 0, 14.2, -0.15, 0, 15.3, -0.12, 0.5, 0.46), M.skin, 0xd9a180]);

  const pick = (X, y, z) => { let b = 99, k = 0; for (let i = 0; i < parts.length; i++) { const d = parts[i][0](X, y, z); if (d < b) { b = d; k = i; } } return [b, k]; };
  const shade = (X, y, z, ao) => {
    const [, m, h] = parts[pick(X, y, z)[1]];
    const w = 0.88 + 0.26 * fbm(X * 2, y * 2, z * 2) + (m === M.leather ? 0.3 * ss(0.6, 1, ao) : 0) + (m === M.fleece ? 0.3 * noise(X * 7, y * 7, z * 7) : 0);
    return [[(h >> 16 & 255) / 255 * w, (h >> 8 & 255) / 255 * w, (h & 255) / 255 * w], m];
  };
  // the four closest bones by capsule distance
  const skin = (X, y, z) => {
    const c = [], limb = Math.min(arms(X, y, z), hand(X, y, z)) < Math.min(torso(X, y, z), legs(X, y, z)) && y < 13.2;
    BONES.forEach(([n], i) => {
      const side = n.endsWith('L') ? 1 : n.endsWith('R') ? -1 : 0, s = SEG[side ? n.slice(0, -1) : n];
      if (side && X * side < -0.35) return;
      if (/^(fore|hand)/.test(n) ? !limb : /^(hips|spine|thigh)/.test(n) && limb) return;
      const x = side ? X * side : X;
      c.push([capsule(x, y, z, ...s, 0), i]);
    });
    c.sort((a, b) => a[0] - b[0]);
    const near = c[0][0], out = c.slice(0, 4).map(([d, i]) => [i, Math.pow(Math.max(0, 1 - (d - near) / 0.75), 2)]);
    const sum = out.reduce((a, b) => a + b[1], 0);
    return out.map(([i, w]) => [i, w / sum]);
  };
  return { f: (X, y, z) => pick(X, y, z)[0], shade, skin };
}
