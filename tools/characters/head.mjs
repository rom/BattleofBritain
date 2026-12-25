// Sculpts head and shoulders. Face looks along +z, y is up, the origin is
// between the ears. Returns { f, shade, morph } for the mesher.
import { box, capsule, clamp, ellipsoid, fbm, len, mix, noise, ring, smax, smin, sphere, ss } from './sdf.mjs';

export const M = { skin: 0, hair: 1, leather: 2, fleece: 3, cloth: 4, metal: 5, rubber: 6, web: 7, knit: 8, mouth: 9 };
// roughness, metalness, bump kind (see gfx/people.js)
export const SURF = [[0.52, 0, 1], [0.55, 0, 2], [0.42, 0, 3], [0.95, 0, 4], [0.88, 0, 5], [0.28, 0.9, 0], [0.5, 0, 0], [0.75, 0, 5], [0.9, 0, 6], [0.35, 0, 0]];
const rgb = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export const EYE = { x: 0.325, y: 0.03, z: 0.63, r: 0.165 };
const MOUTH = -0.58, GAP = 0.05; // the mouth is sculpted open and closed by a morph
const gap = (x) => Math.sqrt(Math.max(0, 1 - Math.pow(x / 0.235, 2)));

export function sculptHead(p) {
  const fem = p.female ? 1 : 0, S = p.seed * 13.7;
  const faceF = (X, y, z) => {
    const x = Math.abs(X);
    let d = ellipsoid(x, y, z, 0, 0.34, -0.14, 0.77, 0.86, 0.95);
    d = smin(d, ellipsoid(x, y, z, 0, -0.34, 0.14, 0.6 * mix(1, p.jaw, 0.5), 0.8, 0.68), 0.34);
    // mandible and chin
    d = smin(d, capsule(x, y, z, 0.5 * p.jaw, -0.5, -0.02, 0.17, -0.98, 0.55, 0.13 - fem * 0.02, 0.15), 0.26);
    d = smin(d, sphere(x, y, z, 0.05, -1.0 + 0.05 * fem, 0.62, 0.17 * mix(1, p.jaw, 0.6)), 0.2);
    // cheekbones, brow, temples
    d = smin(d, ellipsoid(x, y, z, 0.44, -0.12, 0.5, 0.17, 0.12, 0.17), 0.22);
    d = smin(d, capsule(x, y, z, 0.12, 0.19, 0.76, 0.45, 0.21, 0.6, 0.06 + 0.035 * p.brow, 0.05), 0.16);
    d = smax(d, -sphere(x, y, z, 0.98, 0.3, 0.55, 0.3), 0.3);
    // eye sockets
    d = smax(d, -ellipsoid(x, y, z, EYE.x, EYE.y, 0.88, 0.2, 0.135, 0.2), 0.14);
    // nose
    const n = p.nose;
    d = smin(d, capsule(x, y, z, 0, 0.14, 0.76, 0, -0.24, 0.94 + 0.09 * n, 0.065, 0.075 * n), 0.12);
    d = smin(d, sphere(x, y, z, 0, -0.27, 0.95 + 0.09 * n, 0.1 * n), 0.07);
    d = smin(d, ellipsoid(x, y, z, 0.105 * n, -0.3, 0.9 + 0.03 * n, 0.07 * n, 0.065, 0.1), 0.05);
    d = smax(d, -ellipsoid(x, y, z, 0.062 * n, -0.355, 0.95 + 0.04 * n, 0.034, 0.045, 0.052), 0.025);
    // nasolabial folds deepen with age
    d += (0.016 + 0.026 * p.age) * Math.exp(-Math.pow(capsule(x, y, z, 0.18, -0.3, 0.88, 0.32, -0.62, 0.7, 0) / 0.045, 2));
    // muzzle and lips
    d = smin(d, ellipsoid(x, y, z, 0, MOUTH, 0.56, 0.32, 0.25, 0.3), 0.15);
    const full = 1 + fem * 0.4, c = 0.1 * x * x * 4; // corners fall back
    d = smin(d, capsule(x, y, z, 0.035, MOUTH + 0.055, 0.865, 0.22, MOUTH + 0.028, 0.745, 0.042 * full, 0.018), 0.035);
    d = smin(d, capsule(x, y, z, 0, MOUTH - 0.066 - 2 * GAP, 0.845, 0.215, MOUTH - 0.012, 0.735, 0.054 * full, 0.018), 0.035);
    d = smax(d, -ellipsoid(x, y, z, 0, MOUTH - GAP, 0.8, 0.232, GAP + 0.008, 0.27), 0.016);
    d += 0.02 * Math.exp(-(x * x) / 0.0025 - Math.pow((y - MOUTH - 0.17) / 0.06, 2)); // philtrum
    d += 0.03 * Math.exp(-Math.pow((y - MOUTH + 0.25) / 0.05, 2) - (x * x) / 0.03) * ss(0.4, 0.7, z);
    // ears
    let e = ellipsoid(x - 0.1 * z, y, z, 0.79, -0.05, -0.12, 0.06, 0.25, 0.16);
    e = smax(e, -ellipsoid(x - 0.1 * z, y, z, 0.86, -0.02, -0.08, 0.06, 0.15, 0.09), 0.04);
    d = smin(d, e, 0.05);
    // neck, throat, trapezius
    d = smin(d, capsule(x, y, z, 0.05, -0.6, -0.22, 0.08, -1.95, -0.32, 0.46 - fem * 0.07, 0.5 - fem * 0.07), 0.16);
    d = smin(d, capsule(x, y, z, 0.62, -0.3, -0.22, 0.12, -1.75, 0.12, 0.06, 0.09), 0.16);
    if (!fem) d = smin(d, sphere(x, y, z, 0, -1.32, 0.18, 0.09), 0.12);
    // lids: the face bulges round the eyeball, with an almond opening; the
    // moving lids are added at run time
    const er = len(x - EYE.x, y - EYE.y, z - EYE.z);
    d = smin(d, er - EYE.r - 0.02, 0.07);
    const u = (x - EYE.x) / 0.155, al = Math.abs(y - EYE.y + 0.004) - (0.1 + fem * 0.006) * Math.sqrt(Math.max(0, 1 - u * u)) + Math.max(0, Math.abs(u) - 1);
    d = smax(d, -Math.max(al, EYE.r - 0.035 - er, EYE.z - z), 0.012);
    // forehead and crow's feet wrinkles
    if (p.age > 0.2) d += 0.007 * p.age * Math.sin(y * 62 + noise(X * 3, y, z) * 2) * ss(0.36, 0.45, y) * ss(0.85, 0.6, y) * ss(0.4, 0.7, z);
    if (p.head !== 'helmet') d = Math.max(d, y - 0.72); // nothing pokes through the cap
    return d + 0.012 * noise(X * 2.3 + S, y * 2.3, z * 2.3);
  };

  // hair
  const hairF = (X, y, z) => {
    const x = Math.abs(X); let d = 9;
    const strands = 0.018 * Math.sin(X * 46 + 5 * noise(X * 3, y * 3 + S, z * 3)) + 0.03 * noise(X * 7, y * 5 + S, z * 5);
    if (p.head === 'waaf') {
      d = ellipsoid(x, y, z, 0, 0.36, -0.2, 0.86, 0.92, 1.0);
      d = smax(d, -ellipsoid(x, y, z, 0, -0.32, 0.72, 0.64, 0.92, 0.72), 0.1);
      // victory-roll curls round the nape and the ears
      d = smin(d, capsule(x, y, z, 0.74, -0.28, -0.05, 0.78, -0.72, -0.28, 0.2, 0.24), 0.14);
      d = smin(d, capsule(x, y, z, 0.7, -0.78, -0.35, 0, -0.86, -0.78, 0.26, 0.28), 0.18);
      d = smin(d, ellipsoid(x, y, z, 0.42, 0.58, 0.6, 0.3, 0.16, 0.2), 0.12);
      d = Math.max(smax(d, -1.12 - y, 0.1) + strands * 1.5, y - 0.44 + 0.12 * z);
    } else if (p.head === 'cap') {
      // short back and sides, sideburns to the middle of the ear
      d = faceF(X, y, z) - 0.04 + strands * 0.8;
      d = Math.max(d, y - 0.5, z - 0.3 + 0.55 * (0.45 - y), z > -0.35 ? -0.02 - y : -0.62 - y);
    }
    // eyebrows
    const by = 0.225 + 0.03 * Math.sin(clamp((x - 0.13) / 0.36, 0, 1) * 3.1);
    const eb = Math.max(capsule(x, y, 0, 0.14, by - 0.015, 0, 0.47, by - 0.012, 0, 0.03 + 0.012 * p.brow, 0.012), 0.45 - z);
    const bf = Math.max(eb, faceF(X, y, z) - 0.02) + 0.004 * Math.sin((x * 1.4 - y) * 120);
    d = Math.min(d, bf);
    if (p.moustache) {
      const h = p.moustache === 'handlebar';
      let m = capsule(x, y, z, 0.03, MOUTH + 0.125, 0.905, h ? 0.3 : 0.2, MOUTH + (h ? 0.05 : 0.06), h ? 0.76 : 0.8, 0.058, h ? 0.04 : 0.022);
      if (h) m = smin(m, capsule(x, y, z, 0.3, MOUTH + 0.05, 0.76, 0.46, MOUTH + 0.17, 0.66, 0.04, 0.012), 0.05);
      d = Math.min(d, m + 0.012 * Math.sin((x * 1.2 + y * 0.8) * 95));
    }
    return d;
  };

  // headgear: distance and material per part
  const lw = p.side === 'lw';
  const parts = [];
  if (p.head === 'helmet') {
    const shell = (X, y, z) => {
      const x = Math.abs(X);
      let d = faceF(X, y, z) - 0.075;
      d = smin(d, ellipsoid(x, y, z, 0, 0.36, -0.16, 0.83, 0.93, 1.02), 0.1);
      const cut = smin(ellipsoid(x, y, z, 0, -0.32, 0.92, 0.565, 0.86, 0.86), y + 1.12 - z * 0.25, 0.1); // face opening and hem
      d = smax(d, -cut, 0.04);
      d = smax(d, -(y + 1.18), 0.04);
      const seam = Math.min(Math.abs(X), Math.abs(x - 0.42 + 0.1 * (y - 0.4)));
      d -= 0.016 * Math.exp(-Math.pow(seam / 0.028, 2)) * ss(0.2, 0.4, y);
      d -= 0.02 * Math.exp(-Math.pow(cut / 0.045, 2)); // rolled hem
      return d + 0.012 * fbm(X * 4 + S, y * 4, z * 4);
    };
    parts.push([shell, M.leather, lw ? 0x4a3524 : 0x4b2f1d]);
    // earphones: padded leather cup with a metal cap
    parts.push([(X, y, z) => {
      const x = Math.abs(X) - 0.83, r = len(0, y + 0.1, z + 0.12);
      return Math.max(Math.abs(x - 0.06) - 0.13, r - 0.31) - 0.035;
    }, M.leather, lw ? 0x33261b : 0x2c1c12]);
    parts.push([(X, y, z) => {
      const x = Math.abs(X) - 1.03, r = len(0, y + 0.1, z + 0.12);
      return Math.min(Math.max(Math.abs(x) - 0.035, r - 0.21), Math.max(Math.abs(x - 0.04) - 0.03, r - 0.09)) - 0.012;
    }, M.rubber, 0x1b1b1c]);
    // chin strap
    parts.push([(X, y, z) => {
      const x = Math.abs(X), a = capsule(x, y, z, 0.72, -0.45, 0.06, 0.28, -1.16, 0.42, 0.045), b = capsule(x, y, z, 0.28, -1.16, 0.42, 0, -1.2, 0.5, 0.045);
      return Math.max(Math.min(a, b), Math.abs(faceF(X, y, z) - 0.045) - 0.022);
    }, M.leather, 0x2e1d12]);
    parts.push([(X, y, z) => box(X, y, z, 0.62, -0.62, 0.17, 0.05, 0.06, 0.07, 0.01), M.metal, 0xb9b3a2]);
    if (p.goggles === 'up') {
      const G = (X, y, z) => { // goggle space: tilted back on the forehead
        const c = Math.cos(-0.62), s = Math.sin(-0.62), yy = y - 0.8, zz = z - 0.79;
        return [X, yy * c - zz * s, yy * s + zz * c + 0.1 * X * X];
      };
      parts.push([(X, y, z) => { const [a, b, c] = G(X, y, z); const x = Math.abs(a); return Math.min(ring(x, b, c, 0.31, 0, 0.09, 0.235, 0.175, 0.034), capsule(x, b, c, 0, 0.04, 0.1, 0.1, 0.02, 0.1, 0.032)); }, M.metal, lw ? 0x8b8b86 : 0xa88a4a]);
      parts.push([(X, y, z) => { const [a, b, c] = G(X, y, z); const x = Math.abs(a); const o = ellipsoid(x, b, c, 0.31, 0, -0.01, 0.29, 0.225, 0.15); return Math.max(o, -ellipsoid(x, b, c, 0.31, 0, 0.12, 0.215, 0.155, 0.16)); }, M.rubber, 0x2b2320]);
      parts.push([(X, y, z) => { // strap round the helmet
        const y2 = y - (0.78 - 0.42 * ss(0.6, -0.9, z));
        return Math.max(shell(X, y, z) - 0.03, Math.abs(y2) - 0.085, z - 0.62);
      }, M.web, lw ? 0x5c5348 : 0x6a6254]);
    }
    if (lw) parts.push([(X, y, z) => { // throat microphone
      const x = Math.abs(X), d = Math.abs(faceF(X, y, z) - 0.03) - 0.022;
      return Math.min(Math.max(d, Math.abs(y + 1.38 + 0.15 * z) - 0.05), box(x, y, z, 0.2, -1.4, 0.3, 0.09, 0.1, 0.06, 0.03));
    }, M.rubber, 0x17150f]);
  } else {
    // peaked cap / WAAF cap: band, soft crown, visor, badge
    const w = p.head === 'waaf', cloth = p.cloth ?? (lw ? 0x6f7f8c : 0x5a6b7e);
    const T = (y, z) => { const c = Math.cos(0.1), s = Math.sin(0.1); return [y * c - z * s, y * s + z * c]; };
    parts.push([(X, y, z) => { const [b, c] = T(y - 0.52, z + 0.1); const e = (len(X / 0.86, c / 1.04, 0) - 1) * 0.86; return Math.max(Math.abs(e) - 0.035, Math.abs(b) - 0.15) - 0.01; }, M.web, lw ? 0x3b352e : 0x17181b]);
    parts.push([(X, y, z) => {
      const [b, c] = T(y - 0.52, z + 0.1);
      const top = w ? 0.5 : 0.36, r = w ? 1.0 : 1.12;
      let d = ellipsoid(X, b, c, 0, top, 0.02, r, w ? 0.3 : 0.2, r * 1.1);
      d = smin(d, Math.max((len(X / 0.87, c / 1.05, 0) - 1) * 0.87, Math.abs(b - 0.22) - 0.15), 0.1);
      if (!w) d -= 0.022 * Math.exp(-Math.pow((b - top) / 0.028, 2)); // piping
      return Math.max(d, -(b - 0.12)) + 0.022 * noise(X * 2.6 + S, b * 3, c * 2.6);
    }, M.cloth, cloth]);
    parts.push([(X, y, z) => { // visor
      const c = Math.cos(0.42), s = Math.sin(0.42), yy = y - 0.5, zz = z - 0.8, b = yy * c + zz * s + 0.25 * X * X, d = -yy * s + zz * c;
      const o = (len(X / 0.78, (d + 0.28) / 0.72, 0) - 1) * 0.7;
      return Math.max(o, Math.abs(b) - 0.018, -(len(X / 0.84, (z + 0.1) / 1.02, 0) - 1)) - 0.008;
    }, w ? M.cloth : M.rubber, w ? cloth : 0x141416]);
    parts.push([(X, y, z) => { // badge: wreath, crown or wings
      const [b, c] = T(y - 0.55, z - 0.93), x = Math.abs(X);
      const wreath = ring(x, b, c, 0, 0, 0, 0.115, 0.1, 0.026) + 0.008 * Math.sin(Math.atan2(b, x) * 26);
      const top = lw ? capsule(x, b, c, 0, 0.2, -0.03, 0.22, 0.24, -0.06, 0.028, 0.012) : Math.min(sphere(x, b, c, 0, 0.16, -0.01, 0.052), capsule(x, b, c, 0.02, -0.01, 0.01, 0.1, 0.02, 0, 0.02));
      return Math.min(wreath, top, sphere(x, b, c, 0, 0, 0, 0.042));
    }, M.metal, lw ? 0xc4c7c9 : 0xc9a24a]);
    if (!w) parts.push([(X, y, z) => { const [b, c] = T(y - 0.44, z + 0.1); return capsule(X * 0, b, (len(X / 0.9, c / 1.09, 0) - 1) * 0.9, 0, 0, 0, 0, 0.001, 0, 0.026) + (c < 0.35 ? 1 : 0) + 0.006 * Math.sin(X * 90); }, lw ? M.metal : M.leather, lw ? 0xb9bdbf : 0x1a1512]);
  }

  // shoulders and clothes
  const T0 = p.torso, chest = fem ? 0.9 : 1;
  const bodyBase = (X, y, z) => {
    const x = Math.abs(X);
    let d = capsule(x, y, z, 0.35, -2.55, -0.38, 1.55 * chest, -2.92, -0.4, 0.5, 0.56);
    d = smin(d, ellipsoid(x, y, z, 0, -4.1, -0.2, 1.75 * chest, 1.75, 1.05), 0.5);
    if (fem) d = smin(d, sphere(x, y, z, 0.62, -4.0, 0.5, 0.56), 0.4);
    return smin(d, capsule(x, y, z, 1.78 * chest, -3.0, -0.4, 2.15 * chest, -5.2, -0.1, 0.56, 0.5), 0.2);
  };
  const folds = (X, y, z, a) => a * fbm(X * 1.7 + S, y * 1.1, z * 1.9) + a * 0.6 * Math.sin(y * 5 + Math.abs(X) * 3.5 + 3 * noise(X, y, z));
  parts.push([(X, y, z) => { // shirt / polo neck / scarf under everything
    const x = Math.abs(X);
    if (p.scarf) { // silk scarf wound twice and tucked into the jacket
      let d = ellipsoid(x, y, z, 0, -1.78 - 0.1 * z, -0.2, 0.68, 0.24, 0.72);
      d = smin(d, ellipsoid(x, y, z, 0.03, -2.02 - 0.1 * z, -0.12, 0.74, 0.2, 0.78), 0.07);
      d = smin(d, ellipsoid(X, y, z, 0.02, -2.45, 0.32, 0.5, 0.62, 0.42), 0.12);
      return d + 0.018 * Math.sin((y * 1.2 + 0.5 * X * (y < -2.1 ? 2.4 : 0.6)) * 21 + 3 * noise(X * 1.6, y * 2, z * 2)) + 0.03 * noise(X * 2.4, y * 3, z * 2.4);
    }
    const col = Math.max(Math.abs((len(x / 0.56, (z + 0.24) / 0.6, 0) - 1) * 0.58) - 0.04, Math.abs(y + 1.72 + 0.2 * z) - 0.24);
    return Math.min(col, ellipsoid(x, y, z, 0, -2.55, 0.12, 0.5, 0.7, 0.42));
  }, p.scarf ? M.knit : M.cloth, p.scarf ?? (lw ? 0xe7e5de : 0xb9c7d6)]);
  if (T0 === 'irvin' || T0 === 'lwjacket' || T0 === 'lwsuit') {
    const suit = T0 === 'lwsuit';
    parts.push([(X, y, z) => {
      const x = Math.abs(X);
      let d = bodyBase(X, y, z) - 0.12 + folds(X, y, z, 0.045);
      d = smax(d, -capsule(x, y, z, 0, -1.6, 0.1, 0, -2.7, 0.75, 0.62, 0.3), 0.08); // V opening
      d -= 0.022 * Math.exp(-Math.pow((x - 1.18 + 0.05 * y) / 0.03, 2)); // seams
      return d;
    }, suit ? M.cloth : M.leather, suit ? 0x8a8468 : lw ? 0x2a2623 : 0x4e2f1c]);
    parts.push([(X, y, z) => { // collar: big fleece on the Irvin, leather or cloth on the others
      const x = Math.abs(X), fl = T0 === 'irvin';
      let d = capsule(x, y, z, 0, -1.72, -0.92, 0.66, -1.86, -0.3, fl ? 0.27 : 0.12, fl ? 0.3 : 0.13);
      d = smin(d, capsule(x, y, z, 0.66, -1.86, -0.3, 0.52, -2.72, 0.6, fl ? 0.3 : 0.13, fl ? 0.24 : 0.12), 0.15);
      if (fl) return d - 0.05 * noise(X * 11, y * 11, z * 11) - 0.05 * noise(X * 5, y * 5, z * 5);
      return d * 0.8 + 0.01 * noise(X * 5, y * 5, z * 5);
    }, T0 === 'irvin' ? M.fleece : suit ? M.cloth : M.leather, T0 === 'irvin' ? 0xd9b98a : suit ? 0x7d785e : 0x231f1c]);
    parts.push([(X, y, z) => { // life jacket: Mae West lobes / kapok tubes
      const x = Math.abs(X);
      if (lw) {
        let d = 9;
        for (let i = 0; i < 5; i++) d = smin(d, capsule(x, y, z, 0.34, -3.0 - i * 0.36, 0.98 - i * 0.012, 1.24, -3.0 - i * 0.36, 0.66, 0.2), 0.05);
        return smin(d, capsule(x, y, z, 0.8, -2.2, -0.1, 0.86, -3.0, 0.8, 0.19), 0.08) + 0.015 * noise(X * 5, y * 5, z * 5);
      }
      let d = capsule(x, y, z, 0.74, -2.12, -0.35, 0.72, -3.0, 0.66, 0.2, 0.33);
      d = smin(d, capsule(x, y, z, 0.72, -3.0, 0.66, 0.66, -4.5, 0.76, 0.33, 0.4), 0.2);
      return d + 0.035 * Math.sin(y * 7 + 2 * noise(X * 2, y * 2, z)) * ss(-2.4, -3, y) + 0.02 * noise(X * 4, y * 4, z * 4);
    }, M.web, lw ? 0xc79a2e : 0xd8a527]);
    parts.push([(X, y, z) => { // harness straps with buckle
      const x = Math.abs(X), s = Math.abs(x - 1.02 - 0.06 * (y + 3)) - 0.11;
      return Math.max(bodyBase(X, y, z) - (0.2), s, -z - 0.6) * 0.9;
    }, M.web, lw ? 0x7a715a : 0xa39877]);
    parts.push([(X, y, z) => Math.min(box(Math.abs(X), y, z, 1.06, -3.25, 0.52, 0.14, 0.1, 0.12, 0.02), Math.max(Math.abs(len(X, y + 4.35, 0) - 0.17) - 0.05, Math.abs(z - 1.02) - 0.08)), M.metal, 0xb8bab4]);
  } else { // service dress tunic: lapels, tie, buttons, ribbons, rank
    parts.push([(X, y, z) => {
      const x = Math.abs(X);
      let d = bodyBase(X, y, z) - 0.07 + folds(X, y, z, 0.026);
      return smax(d, -capsule(x, y, z, 0, -1.6, 0.1, 0, -3.1, 0.95, 0.56, 0.12), 0.05);
    }, M.cloth, p.cloth]);
    parts.push([(X, y, z) => { // lapels
      const x = Math.abs(X), b = Math.abs(bodyBase(X, y, z) - 0.11) - 0.055;
      const c = Math.min(Math.max(Math.abs(x - 0.52 + 0.34 * (-2.2 - y)) - 0.24, y + 2.05 - 0.0, -3.35 - y), Math.max(Math.abs(y + 1.98 + 0.25 * z) - 0.24, x - 0.78));
      const notch = Math.abs(y + 2.42 - 0.35 * (x - 0.6)) < 0.02 && x > 0.52 ? 0.06 : 0;
      return Math.max(b, c + notch);
    }, M.cloth, lerpHex(p.cloth, 0x202830, 0.22)]);
    parts.push([(X, y, z) => { // tie
      const x = Math.abs(X);
      const sh = Math.min(ellipsoid(x, y, z, 0, -2.55, 0.12, 0.5, 0.7, 0.42), Math.abs((len(x / 0.6, (z + 0.24) / 0.62, 0) - 1) * 0.6) - 0.04);
      const w = y > -2.0 ? 0.1 + 0.1 * (y + 2) : 0.065 + 0.11 * (-2 - y);
      return Math.max(sh - (y > -2.08 ? 0.1 : 0.06), x - w, y + 1.8, -z, -3.3 - y) - 0.015;
    }, M.knit, 0x16181d]);
    parts.push([(X, y, z) => { // buttons, collar badges
      let d = 9; const x = Math.abs(X);
      for (const yy of [-3.55, -4.2, -4.85]) d = Math.min(d, ellipsoid(X, y, z, 0.03, yy, 0.93, 0.085, 0.085, 0.05));
      d = Math.min(d, Math.max(ring(x, y, z, 0.48, -2.1, 0.43, 0.07, 0.05, 0.02), -9));
      return d;
    }, M.metal, lw ? 0xc6c8c8 : 0xc9a24a]);
    parts.push([(X, y, z) => { // pilot's wings over the pocket
      const xx = X - 0.98, yy = y + 3.28, b = Math.abs(bodyBase(X, y, z) - 0.1) - 0.03;
      return Math.max(b, Math.min(len(xx, yy, 0) - 0.07, Math.max(Math.abs(yy - 0.08 * Math.cos(xx * 6)) - 0.045, Math.abs(xx) - 0.34))) ;
    }, M.knit, 0xe8e4d6]);
    if (p.ribbons) for (let i = 0; i < 4; i++) parts.push([(X, y, z) => Math.max(Math.abs(bodyBase(X, y, z) - 0.1) - 0.035, Math.abs(X - 0.77 - i * 0.14) - 0.066, Math.abs(y + 3.5) - 0.06), M.knit, [0x6b2f7a, 0xd8d3c4, 0x2b4f8f, 0xa9322b][i]]);
  }

  parts.push([(X, y, z) => { // upper teeth
    const x = Math.abs(X); return Math.max(Math.abs(z - 0.755 + 1.5 * x * x) - 0.03, Math.abs(y - MOUTH - 0.01) - 0.045 - 0.004 * Math.cos(x * 90), x - 0.17) - 0.006;
  }, M.mouth, 0xe9e2d2]);
  const inFace = (y) => y > -2.1;
  // --- combined field; m receives the material when asked for ---
  const pick = (X, y, z) => {
    let best = inFace(y) ? faceF(X, y, z) : 9, k = -1;
    if (y > -1.3 && y < 1.4) { const h = hairF(X, y, z); if (h < best) { best = h; k = -2; } }
    for (let i = 0; i < parts.length; i++) { const d = parts[i][0](X, y, z); if (d < best) { best = d; k = i; } }
    return [best, k];
  };
  const f = (X, y, z) => pick(X, y, z)[0];

  const skin = rgb(p.skin), hair = rgb(p.hair);
  // colours of neighbouring materials run into each other over a few
  // millimetres, so borders are clean at any mesh resolution
  const SOFT = 0.034;
  const shade = (X, y, z, ao) => {
    const ds = []; if (inFace(y)) ds.push([faceF(X, y, z), -1]); if (y > -1.3 && y < 1.4) ds.push([hairF(X, y, z), -2]); parts.forEach((q, i) => ds.push([q[0](X, y, z), i]));
    ds.sort((a, b) => a[0] - b[0]); const [c0, m] = paint(ds[0][1], X, y, z, ao), c = [0, 0, 0]; let w = 0, r = 0, me = 0;
    for (const [d, k] of ds) { const t = 1 - (d - ds[0][0]) / (y < -1.6 ? 0.055 : SOFT); if (t <= 0) break; const q = k === ds[0][1] ? [c0, m] : paint(k, X, y, z, ao), g = t * t; w += g; r += g * SURF[q[1]][0]; me += g * SURF[q[1]][1]; for (let i = 0; i < 3; i++) c[i] += g * q[0][i]; }
    return [c.map((v) => v / w), m, r / w, me / w];
  };
  const paint = (k, X, y, z, ao) => {
    const x = Math.abs(X);
    if (k === -1) {
      let c = skin;
      const lip = Math.max(0, 1 - Math.abs(len((x) / 0.235, (y - MOUTH + GAP) / (0.135 + fem * 0.025), 0)) * 1) * ss(0.7, 0.74, z);
      const warm = 0.55 * Math.exp(-(Math.pow((x - 0.42) / 0.2, 2) + Math.pow((y + 0.24) / 0.2, 2))) * ss(0.2, 0.5, z) + 0.5 * Math.exp(-(x * x / 0.02 + Math.pow((y + 0.28) / 0.13, 2))) * ss(0.8, 0.95, z) + 0.5 * ss(0.72, 0.8, x);
      c = lerp3(c, [0.8, 0.36, 0.27], warm * (fem ? 0.3 : 0.24));
      c = lerp3(c, [0.5, 0.3, 0.26], (fem ? 0.14 : 0.24) * Math.exp(-(Math.pow((x - EYE.x) / 0.19, 2) + Math.pow((y - EYE.y + 0.03) / 0.12, 2))) * ss(0.5, 0.7, z)); // tired eyes
      if (p.stubble || !fem) c = lerp3(c, mix3(hair, [0.3, 0.3, 0.34]), (p.stubble ?? 0.22) * 0.42 * ss(-0.36, -0.62, y - 0.25 * (x - 0.3)) * ss(-1.45, -1.05, y) * (1 - Math.min(1, lip * 6)) * (0.8 + 0.5 * noise(X * 30, y * 30, z * 30)));
      c = lerp3(c, p.lips ? rgb(p.lips) : [0.66, 0.32, 0.29], Math.min(1, lip * 3.2) * (p.lips ? 0.95 : 0.62));
      const cav = ellipsoid(x, y, z, 0, MOUTH - GAP, 0.8, 0.232, GAP + 0.008, 0.27); c = lerp3(c, [0.13, 0.03, 0.03], ss(0.03, 0.008, cav) * ss(0.86, 0.78, z + 1.3 * x * x));
      if (fem) c = lerp3(c, [0.06, 0.03, 0.03], ss(0.022, 0.006, Math.abs(len((x - EYE.x) / 0.165, (y - EYE.y - 0.005) / 0.078, 0) - 1) * 0.1) * ss(-0.01, 0.03, y - EYE.y) * ss(0.7, 0.76, z));
      if (p.scar) c = lerp3(c, [0.93, 0.66, 0.58], 0.8 * ss(0.03, 0.008, capsule(X, y, z, 0.4, 0.14, 0.66, 0.52, -0.42, 0.52, 0)));
      c = mul3(c, 0.95 + 0.1 * noise(X * 9, y * 9, z * 9) + 0.05 * noise(X * 25, y * 25, z * 25));
      return [c, M.skin];
    }
    if (k === -2) return [mul3(hair, 0.62 + 0.5 * (0.5 + 0.5 * Math.sin(X * 60 + 8 * noise(X * 3, y * 3, z * 3))) + 0.2 * noise(X * 12, y * 12, z * 12)), M.hair];
    const [, m, h] = parts[k]; let c = rgb(h);
    if (m === M.leather) c = mul3(c, 0.86 + 0.34 * fbm(X * 3 + S, y * 3, z * 3) + 0.3 * ss(0.55, 0.95, ao)); // worn edges
    else if (m === M.fleece) c = mul3(c, 0.82 + 0.45 * noise(X * 11, y * 11, z * 11));
    else if (m === M.web || m === M.cloth) c = mul3(c, 0.95 + 0.14 * fbm(X * 2, y * 2 + S, z * 2));
    else if (m === M.metal) c = mul3(c, 0.92 + 0.2 * noise(X * 8, y * 8, z * 8));
    return [c, m];
  };
  // jaw (opens the mouth), brow (raises), weights 0..1
  const morph = (X, y, z) => {
    const x = Math.abs(X), k = pick(X, y, z)[1], mid = MOUTH - GAP;
    const near = ss(0.75, 0.35, x) * ss(-0.05, 0.45, z) * ss(-1.45, -1.05, y);
    const strap = k >= 0 ? 0.5 : 1;
    const jaw = ss(MOUTH - 0.12, MOUTH - 0.42, y) * near;
    const lip = k === -1 && z > 0.45 ? gap(x) * ss(mid + 0.012, mid - 0.012, y) * ss(MOUTH - 0.48, MOUTH - 0.17, y) : 0;
    const brow = Math.exp(-(Math.pow((x - 0.32) / 0.22, 2) + Math.pow((y - 0.24) / 0.12, 2))) * ss(0.45, 0.65, z);
    return k === -1 || k === -2 || strap === 0.5 && y < -0.7 && y > -1.3 ? [jaw * strap, k < 0 ? brow : 0, lip] : [0, 0, 0];
  };
  return { f, shade, morph };
}
function mix3(a, b) { return lerp3(a, b, 0.5); }
function lerpHex(a, b, t) { const c = lerp3(rgb(a), rgb(b), t); return (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255); }
