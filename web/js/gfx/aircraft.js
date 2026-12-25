// Aircraft models, built from the real machines' dimensions: lofted
// fuselages, airfoil wings, framed glass, engines, guns and landing gear.
// Model space is metres, nose towards -z, right wing +x, up +y, with the
// origin at the wing's quarter chord. Paint is projected (see skins.js).
import * as T from '../vendor/three.min.js';
import { TAU, clamp, lerp, rng } from '../util.js';
import { makeSkin } from './skins.js';

// part ids understood by the skin shader
export const P = { FUSE: 0, WING: 1, FIN: 2, PLAIN: 3 };

class Builder {
  constructor(lod) { this.lod = lod; this.solid = []; this.glass = []; }
  add(g, part, color = 0xffffff, rough = 0.6, metal = 0) {
    g = g.index ? g : T.mergeVertices(g);
    if (!g.attributes.normal || g.userData.renormal) g.computeVertexNormals();
    const n = g.attributes.position.count, pm = new Float32Array(n * 3), tint = new Float32Array(n * 3), c = new T.Color(color);
    for (let i = 0; i < n; i++) { pm.set([part, rough, metal], i * 3); tint.set([c.r, c.g, c.b], i * 3); }
    const o = new T.BufferGeometry(); o.setIndex(g.index);
    o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal);
    o.setAttribute('pm', new T.BufferAttribute(pm, 3)); o.setAttribute('tint', new T.BufferAttribute(tint, 3));
    this.solid.push(o); return this;
  }
  plain(g, color, rough = 0.6, metal = 0.2) { return this.add(g, P.PLAIN, color, rough, metal); }
}

// --- geometry -----------------------------------------------------------------

const cat = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
/** Interpolates rows [z, ...values] at z. */
function rowAt(rows, z) {
  let i = 0; while (i < rows.length - 2 && rows[i + 1][0] < z) i++;
  const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(rows.length - 1, i + 2)], t = clamp((z - b[0]) / (c[0] - b[0] || 1), 0, 1);
  return b.map((_, k) => { const v = cat(a[k], b[k], c[k], d[k], t); return clamp(v, Math.min(b[k], c[k]) - 0.02, Math.max(b[k], c[k]) + 0.02); });
}
/**
 * Lofts rows [z, halfWidth, top, bottom, exponent] into a closed skin.
 * from/to limit the ring (0 = top, 1 = all the way round).
 */
function loft(rows, { seg = 36, rings = 48, x = 0, arc = 1, cap = true } = {}) {
  const pos = [], idx = [], z0 = rows[0][0], z1 = rows[rows.length - 1][0], n = seg + 1;
  for (let r = 0; r <= rings; r++) {
    const u = r / rings, z = lerp(z0, z1, u), [, w, top, bot, e] = rowAt(rows, z), cy = (top + bot) / 2, hh = (top - bot) / 2, p = 2 / (e || 2);
    for (let s = 0; s <= seg; s++) {
      const a = (s / seg - 0.5) * TAU * arc, sn = Math.sin(a), cs = Math.cos(a);
      pos.push(x + Math.sign(sn) * Math.pow(Math.abs(sn), p) * w, cy + Math.sign(cs) * Math.pow(Math.abs(cs), p) * hh, z);
    }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * n + s, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  if (cap) for (const r of [0, rings]) {
    const c = pos.length / 3, row = rowAt(rows, r ? z1 : z0); pos.push(x, (row[2] + row[3]) / 2, r ? z1 : z0);
    for (let s = 0; s < seg; s++) r ? idx.push(c, r * n + s + 1, r * n + s) : idx.push(c, s, s + 1);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = T.mergeVertices(g, 1e-4); m.computeVertexNormals(); return m;
}
// NACA-like half thickness at chord position t
const foil = (t) => 5 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1036 * t * t * t * t);
/**
 * A wing half. st(s) for s = 0..1 gives { x, y, z (leading edge), c (chord), t (thickness ratio) }.
 * vertical = true builds a fin (x and y swap roles).
 */
function wing(st, { stations = 26, pts = 13, side = 1, vertical = false, symmetric = false } = {}) {
  const pos = [], idx = [], n = pts * 2;
  for (let i = 0; i <= stations; i++) {
    const q = st(1 - Math.pow(1 - i / stations, 1.6));
    for (let k = 0; k < n; k++) {
      const up = k < pts, j = up ? k : n - k, t = Math.pow(j / pts, 1.5), h = foil(t) * q.t * q.c * (symmetric || vertical ? 1 : up ? 1.18 : 0.74);
      const yy = up ? h : -h, camber = symmetric || vertical ? 0 : 0.02 * q.c * Math.sin(Math.PI * t);
      if (vertical) pos.push((q.y || 0) + yy * side, q.x, q.z + t * q.c); else pos.push(q.x * side, q.y + yy + camber, q.z + t * q.c);
    }
  }
  for (let i = 0; i < stations; i++) for (let k = 0; k < n; k++) {
    const a = i * n + k, b = i * n + (k + 1) % n, c = a + n, d = b + n;
    (side > 0) !== vertical ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0, s) => { if (s) g.scale(...(Array.isArray(s) ? s : [s, s, s])); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z); return g; };
const cyl = (r1, r2, h, seg = 14) => new T.CylinderGeometry(r1, r2, h, seg);
const tube = (pts, r, seg = 5) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), Math.max(4, pts.length * 4), r, seg);
const rod = (a, b, r) => { const v = new T.Vector3(...b).sub(new T.Vector3(...a)), g = cyl(r, r, v.length(), 6); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return g; };

// tapered or elliptic planforms with rounded tips
const taper = (o) => (s) => {
  const round = s > o.round ? Math.sqrt(Math.max(0.0004, 1 - Math.pow((s - o.round) / (1 - o.round), 2))) : 1;
  const c0 = lerp(o.root, o.tip, s), c = c0 * lerp(1, round, o.rf ?? 0.9), y = o.gull ? (s < o.kink ? o.y - s / o.kink * o.gull : o.y - o.gull + (s - o.kink) / (1 - o.kink) * o.rise) : o.y + s * o.dih;
  return { x: o.x0 + s * (o.half - o.x0), y, z: o.z + s * o.sweep + (c0 - c) * 0.42, c, t: lerp(o.t0 ?? 0.14, o.t1 ?? 0.09, s) };
};
const ellip = (o) => (s) => {
  const c = o.root * Math.sqrt(Math.max(0.0006, 1 - Math.pow(s, o.pow ?? 2.15)));
  return { x: o.x0 + s * (o.half - o.x0), y: o.y + s * o.dih, z: o.z + (o.root - c) * (o.lead ?? 0.3), c, t: lerp(o.t0 ?? 0.13, o.t1 ?? 0.07, s) };
};

/** Glazing: a lofted shell plus frames along rings and stringers. */
function glazing(b, rows, { rings, strings, arc = 0.5, r = 0.022, seg = 20, color = 0x4b5236 }) {
  b.glass.push(loft(rows, { seg: b.lod ? 10 : seg, rings: b.lod ? 8 : 24, arc, cap: false }));
  const pt = (z, a) => { const [, w, top, bot, e] = rowAt(rows, z), p = 2 / (e || 2), sn = Math.sin(a), cs = Math.cos(a); return [Math.sign(sn) * Math.pow(Math.abs(sn), p) * (w + 0.006), (top + bot) / 2 + Math.sign(cs) * Math.pow(Math.abs(cs), p) * ((top - bot) / 2 + 0.006), z]; };
  const A = Math.PI * arc, k = b.lod ? 5 : 12;
  for (const z of rings) b.plain(tube(Array.from({ length: k + 1 }, (_, i) => pt(z, lerp(-A, A, i / k))), r, 4), color, 0.55, 0.1);
  const z0 = rows[0][0], z1 = rows[rows.length - 1][0];
  for (const a of strings) b.plain(tube(Array.from({ length: 9 }, (_, i) => pt(lerp(z0 + 0.01, z1 - 0.01, i / 8), a * A)), r, 4), color, 0.55, 0.1);
}
function pilot(b, x, y, z, side, s = 1) {
  if (b.lod) { b.plain(at(new T.SphereGeometry(0.16, 8, 6), x, y, z), 0x3a2618, 0.6, 0); return; }
  const leather = side === 'raf' ? 0x4b2f1d : 0x3c2c20;
  b.plain(at(new T.SphereGeometry(0.135, 20, 16), x, y, z, 0, 0, 0, [0.92, 1.08, 1.05]), leather, 0.5, 0);
  b.plain(at(new T.SphereGeometry(0.115, 16, 12), x, y - 0.025, z - 0.045, 0, 0, 0, [0.82, 1.0, 0.95]), 0xd39c7c, 0.6, 0);
  b.plain(at(new T.SphereGeometry(0.06, 10, 8), x, y - 0.085, z - 0.115), 0x1d1f1e, 0.6, 0); // oxygen mask
  for (const q of [-1, 1]) {
    b.plain(at(new T.TorusGeometry(0.036, 0.011, 6, 14), x + q * 0.045, y + 0.02, z - 0.143), 0x8c7440, 0.3, 0.8);
    b.plain(at(cyl(0.05, 0.05, 0.05, 12), x + q * 0.128, y - 0.015, z, 0, 0, Math.PI / 2), 0x191919, 0.5, 0);
  }
  b.plain(at(new T.CapsuleGeometry(0.17, 0.22, 5, 14), x, y - 0.33, z + 0.03, 0, 0, Math.PI / 2, [1, 1, 0.85]), side === 'raf' ? 0x5a3a24 : 0x35302a, 0.7, 0);
  b.plain(at(new T.BoxGeometry(0.42, 0.78, 0.09), x, y - 0.24, z + 0.2), 0x2b2f28, 0.7, 0.1); // seat and head armour
}

function spinner(b, z, y, r, len, x = 0) {
  const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new T.Vector2(r * Math.pow(Math.sin(t * Math.PI / 2), 0.72), -t * len)); }
  return { x, y, z, r, len, geo: at(new T.LatheGeometry(pts, b.lod ? 12 : 28), 0, 0, 0, Math.PI / 2) };
}
function exhausts(b, x, y, z, n, step, r = 0.055, slope = 0) {
  if (b.lod) return;
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) b.plain(at(new T.CapsuleGeometry(r, 0.16, 3, 8), x[0] + s * x[1], y + slope * i, z + i * step, 1.05, 0, s * 0.5), 0x4a3227, 0.55, 0.7);
}
function wheel(b, x, y, z, r, w = 0.18) {
  const t = b.lod ? 8 : 20;
  b.gear.push([at(new T.TorusGeometry(r - w * 0.45, w * 0.5, 8, t), x, y, z, 0, Math.PI / 2, 0, [1, 1, 1.05]), 0x1c1c1c, 0.9, 0], [at(cyl(r * 0.62, r * 0.62, w * 0.7, t), x, y, z, 0, 0, Math.PI / 2), 0x8d9296, 0.4, 0.7]);
}

// --- the eight types --------------------------------------------------------------
// Rows are [z, half width, top, bottom, superellipse exponent].

const TYPES = {
  spitfire: {
    span: 11.23, side: 'raf', gearH: 1.75,
    fuse: [[-2.62, 0.33, 0.3, -0.36, 2], [-2.3, 0.4, 0.38, -0.5, 2.2], [-1.4, 0.45, 0.47, -0.68, 2.4], [-0.4, 0.46, 0.52, -0.72, 2.4], [0.4, 0.46, 0.6, -0.72, 2.2], [1.2, 0.44, 0.74, -0.66, 2.1], [2.0, 0.39, 0.7, -0.52, 2], [3.4, 0.28, 0.55, -0.26, 2], [4.8, 0.15, 0.4, 0.0, 2], [5.9, 0.04, 0.32, 0.18, 2]],
    build(b, d) {
      const w = ellip({ x0: 0.3, half: 5.61, y: -0.42, dih: 0.55, z: -0.78, root: 2.62, lead: 0.32 });
      const t = ellip({ x0: 0.05, half: 1.6, y: 0.3, dih: 0, z: 4.45, root: 1.28, lead: 0.62, pow: 2.4, t0: 0.09 });
      wings(b, w, t);
      fin(b, (s) => ({ x: 0.2 + s * 1.28, z: 4.55 + s * 0.72 + 0.35 * s ** 4, c: 1.5 * Math.sqrt(1 - Math.pow(s, 2.6)) + 0.02, t: 0.08 }));
      glazing(b, [[0.28, 0.27, 0.66, 0.36], [0.62, 0.33, 0.99, 0.32], [1.0, 0.35, 1.1, 0.32], [1.42, 0.34, 1.07, 0.34], [1.95, 0.27, 0.86, 0.38], [2.2, 0.2, 0.72, 0.42]], { rings: [0.62, 1.42, 1.95], strings: [-0.62, 0.62], r: 0.018 });
      d.eye = [0, 0.93, 1.05]; pilot(b, 0, 0.86, 1.12, 'raf');
      d.props = [[spinner(b, -2.6, -0.02, 0.33, 0.62), 1.63, 3]];
      exhausts(b, [0, 0.42], 0.14, -2.0, 3, 0.36, 0.07);
      b.add(at(loft([[-0.5, 0.0, 0.05, -0.05], [-0.3, 0.17, 0.1, -0.14, 3], [0.3, 0.19, 0.1, -0.17, 3], [0.9, 0.1, 0.08, -0.03]], { seg: 14, rings: 10 }), 1.75, -0.45, 0.9, 0, 0, 0, [1.7, 1.25, 1]), P.WING); // radiator
      b.add(at(cyl(0.09, 0.09, 1, 12), -1.75, -0.48, 0.85, Math.PI / 2), P.WING); // oil cooler
      b.add(at(loft([[-1.0, 0.02, 0, -0.03], [-0.8, 0.12, 0.0, -0.16, 3], [0.3, 0.1, 0.0, -0.12]], { seg: 12, rings: 8 }), 0, -0.7, 0), P.FUSE); // carburettor intake
      for (const s of [-1, 1]) for (const x of [2.05, 2.75, 3.3, 4.1]) wgun(b, w, s, x, 5.61, 0.022, 0.16);
      if (!b.lod) { b.plain(rod([0, 0.95, 2.3], [0, 1.45, 2.35], 0.018), 0x3a3f33); b.plain(rod([0, 1.44, 2.35], [0, 1.52, 5.6], 0.004), 0x222222); b.plain(at(new T.CapsuleGeometry(0.035, 0.26, 3, 8), 0, 1.02, 0.62, 0, 0, Math.PI / 2, [1, 1, 1]), 0x3a3f33); }
      gear(b, 0.88, -0.5, -0.55, 1.28, 0.3, 0.36, 5.2, 0.1);
      d.guns = [[2.05, -0.3, -1], [-2.05, -0.3, -1], [2.75, -0.24, -1], [-2.75, -0.24, -1]];
    },
  },
  hurricane: {
    span: 12.19, side: 'raf', gearH: 1.85,
    fuse: [[-2.85, 0.34, 0.24, -0.42, 2], [-2.4, 0.42, 0.36, -0.58, 2.3], [-1.4, 0.48, 0.5, -0.78, 2.5], [-0.3, 0.5, 0.62, -0.86, 2.5], [0.5, 0.5, 0.78, -0.86, 2.3], [1.3, 0.48, 0.98, -0.8, 2.1], [2.2, 0.42, 0.9, -0.64, 2], [3.8, 0.3, 0.68, -0.32, 2], [5.4, 0.16, 0.48, 0.0, 2], [6.5, 0.05, 0.36, 0.14, 2]],
    build(b, d) {
      const w = taper({ x0: 0.3, half: 6.1, y: -0.56, dih: 0.42, z: -0.85, sweep: 0.35, root: 2.6, tip: 1.45, round: 0.74, t0: 0.18, t1: 0.11 });
      const t = taper({ x0: 0.05, half: 1.68, y: 0.38, dih: 0, z: 5.0, sweep: 0.22, root: 1.35, tip: 0.9, round: 0.5, t0: 0.09 });
      wings(b, w, t);
      fin(b, (s) => ({ x: 0.3 + s * 1.38, z: 5.05 + s * 0.55 + 0.3 * s ** 3, c: 1.62 * Math.sqrt(1 - Math.pow(s, 3)) + 0.02, t: 0.09 }));
      glazing(b, [[0.2, 0.28, 0.8, 0.5], [0.5, 0.34, 1.14, 0.46], [0.9, 0.36, 1.28, 0.46], [1.5, 0.35, 1.26, 0.48], [1.95, 0.29, 1.08, 0.56], [2.25, 0.2, 0.93, 0.62]], { rings: [0.5, 0.86, 1.2, 1.54, 1.95], strings: [-0.6, 0, 0.6], r: 0.018 });
      d.eye = [0, 1.1, 1.0]; pilot(b, 0, 1.03, 1.08, 'raf');
      d.props = [[spinner(b, -2.83, -0.08, 0.34, 0.6), 1.7, 3]];
      exhausts(b, [0, 0.45], 0.1, -2.05, 3, 0.4, 0.07);
      b.add(loft([[-0.1, 0.12, -0.7, -0.95, 3], [0.15, 0.32, -0.66, -1.16, 3.5], [0.9, 0.34, -0.66, -1.18, 3.5], [1.7, 0.2, -0.6, -0.86, 3]], { seg: 18, rings: 12 }), P.FUSE); // belly radiator
      b.plain(at(new T.BoxGeometry(0.56, 0.4, 0.05), 0, -0.93, 0.14), 0x1a1a18, 0.9, 0);
      for (const s of [-1, 1]) for (const x of [2.35, 2.55, 2.75, 2.95]) wgun(b, w, s, x, 6.1, 0.024, 0.1);
      if (!b.lod) { b.plain(rod([0, 1.0, 2.5], [0, 1.62, 2.56], 0.02), 0x3a3f33); b.plain(rod([0, 1.6, 2.56], [0, 1.68, 6.1], 0.004), 0x222222); }
      gear(b, 1.15, -0.6, -0.6, 1.25, 0.34, 0.4, 5.9, 0.08);
      d.guns = [[2.35, -0.4, -1], [-2.35, -0.4, -1], [2.95, -0.36, -1], [-2.95, -0.36, -1]];
    },
  },
  bf109: {
    span: 9.87, side: 'lw', gearH: 1.7,
    fuse: [[-2.35, 0.34, 0.28, -0.38, 2], [-2.0, 0.42, 0.4, -0.52, 2.5], [-1.2, 0.45, 0.48, -0.6, 2.8], [-0.3, 0.45, 0.52, -0.62, 2.6], [0.5, 0.44, 0.58, -0.6, 2.3], [1.3, 0.41, 0.66, -0.52, 2.1], [2.4, 0.33, 0.56, -0.36, 2], [3.8, 0.22, 0.44, -0.14, 2], [5.2, 0.1, 0.36, 0.08, 2], [5.8, 0.04, 0.32, 0.16, 2]],
    build(b, d) {
      const w = taper({ x0: 0.3, half: 4.93, y: -0.44, dih: 0.52, z: -0.62, sweep: 0.34, root: 2.16, tip: 1.1, round: 0.93, rf: 0.55, t0: 0.145, t1: 0.11 });
      const t = taper({ x0: 0.05, half: 1.5, y: 0.62, dih: 0, z: 4.55, sweep: 0.28, root: 1.08, tip: 0.62, round: 0.86, rf: 0.6, t0: 0.08 });
      wings(b, w, t);
      fin(b, (s) => ({ x: 0.28 + s * 1.2, z: 4.55 + s * 0.6, c: lerp(1.35, 0.72, s) * (s > 0.8 ? Math.sqrt(1 - ((s - 0.8) / 0.2) ** 2 * 0.9) : 1), t: 0.08 }));
      for (const s of [-1, 1]) b.plain(rod([s * 0.08, 0.05, 4.95], [s * 0.85, 0.6, 4.95], 0.028), 0x6d7a76); // tailplane struts
      glazing(b, [[0.12, 0.28, 0.62, 0.36, 3], [0.46, 0.33, 0.98, 0.32, 4.5], [0.9, 0.34, 1.02, 0.32, 5], [1.36, 0.33, 1.0, 0.34, 5], [1.95, 0.24, 0.7, 0.4, 3]], { rings: [0.46, 0.92, 1.38], strings: [-0.94, -0.5, 0.5, 0.94], r: 0.022, color: 0x5d6660 });
      d.eye = [0, 0.84, 0.98]; pilot(b, 0, 0.76, 1.06, 'lw');
      d.props = [[spinner(b, -2.33, -0.05, 0.34, 0.58), 1.55, 3]];
      if (!b.lod) b.plain(at(cyl(0.07, 0.07, 0.1, 12), 0, -0.05, -2.93, Math.PI / 2), 0x222222);
      exhausts(b, [0, 0.44], -0.14, -1.85, 6, 0.2, 0.045);
      b.add(loft([[-2.1, 0.1, -0.46, -0.6, 3], [-1.8, 0.2, -0.42, -0.76, 4], [-0.9, 0.18, -0.46, -0.66, 3]], { seg: 14, rings: 8 }), P.FUSE); // oil cooler
      b.add(at(cyl(0.12, 0.1, 0.42, 12), -0.5, 0.22, -1.1, Math.PI / 2), P.FUSE); // supercharger intake
      for (const s of [-1, 1]) {
        b.add(at(loft([[-0.5, 0.02, 0.05, -0.05], [-0.3, 0.42, 0.1, -0.13, 5], [0.35, 0.42, 0.1, -0.16, 5], [0.7, 0.38, 0.06, 0.0, 5]], { seg: 14, rings: 10 }), s * 1.65, -0.42, 0.55), P.WING);
        wgun(b, w, s, 2.5, 4.93, 0.035, 0.42); gun(b, s * 0.14, 0.47, -1.62, 0.02, 0.4);
      }
      gear(b, 0.95, -0.46, -0.75, 1.3, 0.3, 0.35, 5.0, 0.06, 0.28);
      d.guns = [[2.5, -0.26, -1], [-2.5, -0.26, -1], [0.14, 0.47, -2], [-0.14, 0.47, -2]];
    },
  },
  bf110: {
    span: 16.25, side: 'lw', gearH: 2.0,
    fuse: [[-3.7, 0.04, -0.08, -0.16, 2], [-3.4, 0.26, 0.14, -0.38, 2], [-2.6, 0.42, 0.34, -0.56, 2.2], [-1.4, 0.48, 0.5, -0.62, 2.3], [0, 0.48, 0.55, -0.62, 2.3], [2, 0.46, 0.58, -0.58, 2.1], [4, 0.36, 0.5, -0.4, 2], [6.4, 0.2, 0.38, -0.1, 2], [8.2, 0.04, 0.26, 0.12, 2]],
    build(b, d) {
      const w = taper({ x0: 0.3, half: 8.12, y: -0.4, dih: 0.78, z: -1.05, sweep: 0.7, root: 3.0, tip: 1.25, round: 0.94, rf: 0.6, t0: 0.16, t1: 0.1 });
      const t = taper({ x0: 0.05, half: 2.55, y: 0.36, dih: 0, z: 6.6, sweep: 0.1, root: 1.5, tip: 1.2, round: 0.97, rf: 0.4, t0: 0.09 });
      wings(b, w, t);
      for (const s of [-1, 1]) fin(b, (q) => ({ x: -0.42 + q * 1.75, y: s * 2.5, z: 6.35 + 0.32 * (1 - Math.sin(Math.PI * Math.min(1, q * 1.15))), c: 1.75 * Math.pow(Math.sin(Math.PI * clamp(q * 0.93 + 0.05, 0, 1)), 0.42), t: 0.08 }));
      glazing(b, [[-1.5, 0.3, 0.6, 0.3], [-1.05, 0.38, 1.0, 0.3, 3], [-0.5, 0.4, 1.12, 0.3, 3], [1.2, 0.4, 1.12, 0.32, 3], [2.6, 0.36, 0.98, 0.36, 2.6], [3.1, 0.24, 0.7, 0.42, 2]], { rings: [-1.05, -0.5, 0.1, 0.7, 1.3, 1.9, 2.6], strings: [-0.8, -0.35, 0.35, 0.8], r: 0.02, color: 0x57605a });
      d.eye = [0, 0.88, -0.3]; pilot(b, 0, 0.8, -0.2, 'lw'); pilot(b, 0, 0.78, 1.9, 'lw');
      d.props = [];
      for (const s of [-1, 1]) {
        const x = s * 2.35;
        b.add(loft([[-2.9, 0.33, 0.24, -0.44, 2], [-2.5, 0.42, 0.34, -0.62, 2.4], [-1.2, 0.46, 0.36, -0.7, 2.5], [0.4, 0.44, 0.3, -0.62, 2.3], [1.9, 0.26, 0.12, -0.36, 2], [2.9, 0.03, -0.04, -0.12, 2]], { seg: b.lod ? 12 : 26, rings: b.lod ? 10 : 26, x }), P.WING);
        d.props.push([spinner(b, -2.88, -0.1, 0.33, 0.55, x), 1.55, 3]); exhausts(b, [x, 0.43], 0.02, -2.3, 6, 0.2, 0.045);
        b.add(at(loft([[-0.4, 0.02, 0.05, -0.05], [-0.2, 0.45, 0.1, -0.15, 5], [0.4, 0.45, 0.1, -0.18, 5], [0.8, 0.4, 0.05, 0, 5]], { seg: 14, rings: 8 }), s * 3.9, -0.12, 0.4), P.WING);
        gun(b, s * 0.12, 0.1, -3.3, 0.02, 0.3); gun(b, s * 0.26, 0.02, -3.2, 0.02, 0.3); gun(b, s * 0.12, -0.5, -2.9, 0.035, 0.5);
        gearAt(b, x, -0.5, -0.6, 1.5, 0.42);
      }
      mg(b, 0, 0.95, 2.95, 1); b.gear.push([at(new T.TorusGeometry(0.15, 0.07, 6, 14), 0, -0.25, 7.6, 0, Math.PI / 2), 0x1c1c1c, 0.9, 0]);
      d.guns = [[0.12, 0.1, -3.7], [-0.12, 0.1, -3.7], [0.26, 0.02, -3.6], [-0.26, 0.02, -3.6]]; d.turrets = [[0, 1.0, 2.9, 1]];
    },
  },
  ju87: {
    span: 13.8, side: 'lw', gearH: 2.15,
    fuse: [[-3.35, 0.36, 0.28, -0.46, 2.2], [-2.9, 0.46, 0.4, -0.72, 2.6], [-1.8, 0.5, 0.48, -0.78, 2.6], [-0.6, 0.52, 0.56, -0.76, 2.5], [0.8, 0.5, 0.66, -0.72, 2.3], [2.6, 0.44, 0.66, -0.56, 2.1], [4.4, 0.32, 0.52, -0.3, 2], [6.2, 0.18, 0.42, -0.04, 2], [7.2, 0.05, 0.36, 0.14, 2]],
    build(b, d) {
      const w = taper({ x0: 0.3, half: 6.9, y: -0.5, gull: 0.55, kink: 0.24, rise: 1.0, z: -0.85, sweep: 0.25, root: 2.7, tip: 1.35, round: 0.93, rf: 0.5, t0: 0.16, t1: 0.1 });
      const t = taper({ x0: 0.05, half: 2.45, y: 0.55, dih: 0, z: 5.5, sweep: 0.2, root: 1.5, tip: 1.2, round: 0.95, rf: 0.4, t0: 0.09 });
      wings(b, w, t);
      fin(b, (s) => ({ x: 0.3 + s * 1.5, z: 5.35 + s * 0.75, c: lerp(1.95, 1.0, s) * (s > 0.85 ? Math.sqrt(1 - ((s - 0.85) / 0.15) ** 2 * 0.8) : 1), t: 0.08 }));
      for (const s of [-1, 1]) b.plain(rod([s * 0.12, -0.02, 5.95], [s * 1.35, 0.52, 5.95], 0.035), 0x6d7a76);
      glazing(b, [[-0.75, 0.32, 0.6, 0.34], [-0.35, 0.4, 1.12, 0.34, 3], [0.2, 0.42, 1.26, 0.34, 3], [1.3, 0.42, 1.24, 0.36, 3], [2.3, 0.38, 1.12, 0.42, 2.6], [2.7, 0.26, 0.86, 0.5, 2]], { rings: [-0.35, 0.2, 0.7, 1.2, 1.75, 2.3], strings: [-0.8, -0.35, 0.35, 0.8], r: 0.022, color: 0x4d5644 });
      d.eye = [0, 1.02, 0.35]; pilot(b, 0, 0.94, 0.42, 'lw'); pilot(b, 0, 0.9, 1.75, 'lw');
      d.props = [[spinner(b, -3.33, -0.08, 0.36, 0.6), 1.68, 3]]; exhausts(b, [0, 0.47], 0.08, -2.75, 6, 0.24, 0.05);
      b.plain(at(new T.BoxGeometry(0.62, 0.42, 0.06), 0, -0.54, -3.05), 0x1b1c1a, 0.9, 0);
      b.add(loft([[-3.05, 0.34, -0.3, -0.82, 4], [-2.4, 0.36, -0.36, -0.96, 4], [-1.2, 0.26, -0.5, -0.8, 3]], { seg: 16, rings: 8 }), P.FUSE);
      for (const s of [-1, 1]) { // the famous spatted legs, with a siren
        const x = s * 1.92, y = -1.02;
        b.add(loft([[-0.75, 0.02, y - 0.55, y - 0.7], [-0.45, 0.2, y - 0.2, y - 1.0, 2.4], [0.1, 0.24, y - 0.05, y - 1.05, 2.4], [0.7, 0.14, y - 0.2, y - 0.86, 2.2], [1.15, 0.02, y - 0.4, y - 0.55]], { seg: b.lod ? 10 : 22, rings: b.lod ? 8 : 18, x }), P.WING);
        b.add(at(new T.CapsuleGeometry(0.2, 0.55, 4, 12), x, y - 0.12, -0.1, 0, 0, 0, [0.85, 0.8, 1.5]), P.WING);
        b.plain(at(new T.TorusGeometry(0.34, 0.1, 8, 18), x, y - 0.9, -0.05, 0, Math.PI / 2), 0x1c1c1c, 0.9, 0);
        if (!b.lod) { b.plain(at(cyl(0.03, 0.03, 0.36, 6), x, y - 0.1, -0.62, Math.PI / 2), 0x222222); b.plain(at(new T.BoxGeometry(0.42, 0.05, 0.03), x, y - 0.1, -0.8, 0, 0, 0.5), 0x3a2a1a); }
        wgun(b, w, s, 2.6, 6.9, 0.022, 0.3); b.plain(at(new T.BoxGeometry(1.7, 0.1, 0.04), s * 3.9, wingY(w, 3.9, 6.9, 0.3) - 0.2, -0.02, 0, 0, s * 0.18), 0x31382c, 0.7, 0); // dive brakes
      }
      mg(b, 0, 1.15, 2.55, 1); bomb(b, 0, -1.02, 0.1, 1.05); wheel2(b, 0, -0.42, 6.5);
      d.guns = [[2.6, -0.9, -1.4], [-2.6, -0.9, -1.4]]; d.turrets = [[0, 1.2, 2.5, 1]]; d.bay = [0, -1.3, 0.1];
    },
  },
  he111: {
    span: 22.6, side: 'lw', gearH: 2.7, big: true,
    fuse: [[-3.0, 0.78, 0.66, -0.98, 2.1], [-2.0, 0.84, 0.86, -1.02, 2.1], [0, 0.86, 0.95, -1.05, 2.1], [2.5, 0.82, 0.92, -1.0, 2], [5.0, 0.64, 0.8, -0.72, 2], [8, 0.4, 0.62, -0.26, 2], [10.6, 0.12, 0.46, 0.14, 2], [11.3, 0.03, 0.36, 0.26, 2]],
    build(b, d) {
      const w0 = taper({ x0: 0.5, half: 11.3, y: -0.62, dih: 1.25, z: -1.65, sweep: 1.35, root: 4.6, tip: 1.6, round: 0.7, t0: 0.17, t1: 0.09 });
      const t = ellip({ x0: 0.05, half: 3.9, y: 0.42, dih: 0.1, z: 8.1, root: 2.5, lead: 0.45, pow: 2.2, t0: 0.1 });
      wings(b, w0, t);
      fin(b, (s) => ({ x: 0.3 + s * 2.35, z: 7.9 + s * 1.25 + 0.5 * s ** 3, c: 2.95 * Math.sqrt(1 - Math.pow(s, 2.5)) + 0.02, t: 0.08 }));
      glazing(b, [[-4.85, 0.06, -0.26, -0.4, 2], [-4.55, 0.42, 0.08, -0.7, 2], [-3.9, 0.68, 0.42, -0.92, 2], [-2.98, 0.79, 0.68, -0.98, 2.1]], { rings: [-4.55, -4.2, -3.75, -3.3, -3.0], strings: [-0.9, -0.7, -0.5, -0.3, -0.1, 0.1, 0.3, 0.5, 0.7, 0.9], arc: 0.98, r: 0.02, color: 0x4b5340 });
      glazing(b, [[2.2, 0.3, 0.98, 0.7], [2.8, 0.42, 1.35, 0.7, 2.4], [3.9, 0.42, 1.38, 0.68, 2.4], [4.6, 0.26, 0.98, 0.66]], { rings: [2.8, 3.35, 3.9], strings: [-0.5, 0, 0.5], color: 0x4b5340 });
      b.add(loft([[1.2, 0.05, -0.9, -1.06], [1.9, 0.44, -0.8, -1.5, 2.6], [4.0, 0.46, -0.7, -1.56, 2.6], [5.4, 0.3, -0.5, -0.9, 2.2]], { seg: b.lod ? 12 : 24, rings: b.lod ? 8 : 18 }), P.FUSE); // ventral gondola
      glazing(b, [[4.1, 0.38, -0.86, -1.5, 2.6], [4.8, 0.28, -0.8, -1.28, 2.4], [5.1, 0.1, -0.86, -1.06]], { rings: [4.4, 4.8], strings: [-0.6, 0, 0.6], arc: 0.98, color: 0x4b5340 });
      d.eye = [-0.25, 0.2, -3.1]; pilot(b, -0.3, 0.2, -2.9, 'lw'); pilot(b, 0.34, -0.25, -3.35, 'lw'); pilot(b, 0, 1.06, 3.3, 'lw');
      d.props = [];
      for (const s of [-1, 1]) {
        const x = s * 2.75;
        b.add(loft([[-4.35, 0.36, 0.05, -0.68, 2], [-3.9, 0.5, 0.2, -0.95, 2.3], [-2.4, 0.56, 0.3, -1.05, 2.4], [-0.6, 0.54, 0.26, -0.98, 2.3], [1.6, 0.4, 0.0, -0.8, 2], [3.4, 0.05, -0.3, -0.45, 2]], { seg: b.lod ? 12 : 28, rings: b.lod ? 10 : 28, x }), P.WING);
        d.props.push([spinner(b, -4.33, -0.32, 0.36, 0.62, x), 1.75, 3]); exhausts(b, [x, 0.52], -0.12, -3.65, 6, 0.26, 0.055); gearAt(b, x, -0.7, -0.9, 1.9, 0.58);
      }
      mg(b, 0.1, -0.33, -4.85, -1); mg(b, 0, 1.25, 4.25, 1); mg(b, 0, -1.15, 5.05, 1); mg(b, 0.82, 0.25, 2.6, 0); mg(b, -0.82, 0.25, 2.6, 2);
      wheel2(b, 0, -0.35, 9.6);
      d.turrets = [[0, 1.35, 4.2, 1], [0, -1.3, 5.0, 1], [0.1, -0.33, -4.9, -1]]; d.bay = [0, -1.2, 0]; d.guns = [[0.1, -0.33, -5.6]];
    },
  },
  ju88: {
    span: 18.4, side: 'lw', gearH: 2.4, big: true,
    fuse: [[-2.9, 0.62, 0.42, -0.8, 2.2], [-2.0, 0.66, 0.62, -0.84, 2.2], [0, 0.66, 0.7, -0.84, 2.2], [2, 0.62, 0.68, -0.78, 2.1], [4.6, 0.46, 0.56, -0.52, 2], [7.4, 0.28, 0.42, -0.18, 2], [9.4, 0.06, 0.3, 0.1, 2]],
    build(b, d) {
      const w = taper({ x0: 0.4, half: 9.2, y: -0.42, dih: 1.05, z: -1.3, sweep: 1.0, root: 3.7, tip: 1.35, round: 0.9, rf: 0.75, t0: 0.16, t1: 0.09 });
      const t = taper({ x0: 0.05, half: 4.0, y: 0.36, dih: 0.1, z: 6.9, sweep: 0.55, root: 1.95, tip: 1.05, round: 0.86, rf: 0.7, t0: 0.09 });
      wings(b, w, t);
      fin(b, (s) => ({ x: 0.25 + s * 1.95, z: 6.95 + s * 1.05 + 0.2 * s ** 3, c: lerp(2.5, 1.15, s) * (s > 0.8 ? Math.sqrt(1 - ((s - 0.8) / 0.2) ** 2 * 0.92) : 1), t: 0.08 }));
      glazing(b, [[-4.5, 0.1, -0.12, -0.36, 2], [-4.2, 0.4, 0.14, -0.6, 2], [-3.6, 0.56, 0.34, -0.74, 2.1], [-2.88, 0.62, 0.44, -0.8, 2.2]], { rings: [-4.2, -3.85, -3.4, -2.95], strings: [-0.9, -0.72, -0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54, 0.72, 0.9], arc: 0.98, r: 0.02, color: 0x4b5340 });
      glazing(b, [[-2.9, 0.36, 0.52, 0.2], [-2.3, 0.5, 1.02, 0.26, 2.6], [-1.4, 0.54, 1.2, 0.3, 2.6], [-0.5, 0.48, 1.08, 0.36, 2.4], [0, 0.3, 0.78, 0.42]], { rings: [-2.3, -1.8, -1.2, -0.6], strings: [-0.75, -0.35, 0, 0.35, 0.75], color: 0x4b5340 });
      b.add(loft([[-3.6, 0.03, -0.6, -0.74], [-3.0, 0.32, -0.5, -1.16, 2.6], [-1.6, 0.36, -0.5, -1.24, 2.6], [-0.3, 0.2, -0.6, -0.98, 2.2]], { seg: 20, rings: 14, x: 0.18 }), P.FUSE);
      d.eye = [-0.2, 0.86, -1.9]; pilot(b, -0.24, 0.76, -1.75, 'lw'); pilot(b, 0.28, 0.6, -1.3, 'lw'); pilot(b, 0, 0.78, -0.55, 'lw');
      d.props = [];
      for (const s of [-1, 1]) {
        const x = s * 2.6; // annular radiators make the inlines look like radials
        b.add(loft([[-4.0, 0.52, 0.32, -0.76, 2], [-3.6, 0.58, 0.4, -0.84, 2], [-2.4, 0.56, 0.38, -0.82, 2.1], [-0.6, 0.5, 0.28, -0.8, 2.2], [1.6, 0.34, 0.02, -0.62, 2], [3.2, 0.04, -0.2, -0.34, 2]], { seg: b.lod ? 12 : 28, rings: b.lod ? 10 : 28, x }), P.WING);
        b.plain(at(new T.TorusGeometry(0.43, 0.09, 8, 28), x, -0.22, -4.0), 0x59624e, 0.6, 0.1); b.plain(at(new T.CircleGeometry(0.42, 24), x, -0.22, -4.01, 0, Math.PI), 0x161614, 0.9, 0);
        d.props.push([spinner(b, -4.02, -0.22, 0.3, 0.55, x), 1.7, 3]); exhausts(b, [x, 0.53], 0.0, -3.0, 6, 0.24, 0.05); gearAt(b, x, -0.6, -0.9, 1.75, 0.52);
      }
      mg(b, 0.25, 0.62, -2.9, -1); mg(b, 0, 1.05, -0.1, 1); mg(b, 0.18, -1.0, -0.3, 1); wheel2(b, 0, -0.32, 8.0);
      d.turrets = [[0, 1.15, 0, 1], [0.18, -1.1, -0.2, 1]]; d.bay = [0, -1.0, 0.2]; d.guns = [[0.25, 0.62, -3.8]];
    },
  },
  do17: {
    span: 18, side: 'lw', gearH: 2.3, big: true,
    fuse: [[-2.6, 0.58, 0.78, -0.82, 2.3], [-1.6, 0.6, 0.84, -0.86, 2.3], [-0.4, 0.58, 0.72, -0.74, 2.2], [1.6, 0.5, 0.62, -0.5, 2], [4.5, 0.38, 0.52, -0.28, 2], [8, 0.22, 0.42, -0.02, 2], [10.6, 0.04, 0.32, 0.18, 2]],
    build(b, d) {
      const w = taper({ x0: 0.4, half: 9, y: 0.32, dih: 0.42, z: -1.35, sweep: 0.75, root: 3.7, tip: 1.6, round: 0.72, t0: 0.16, t1: 0.09 });
      const t = taper({ x0: 0.05, half: 3.2, y: 0.36, dih: 0, z: 8.5, sweep: 0.1, root: 1.7, tip: 1.45, round: 0.97, rf: 0.4, t0: 0.09 });
      wings(b, w, t);
      for (const s of [-1, 1]) fin(b, (q) => ({ x: -0.55 + q * 2.0, y: s * 3.15, z: 8.2 + 0.4 * (1 - Math.sin(Math.PI * Math.min(1, q * 1.1))), c: 2.0 * Math.pow(Math.sin(Math.PI * clamp(q * 0.92 + 0.05, 0, 1)), 0.45), t: 0.08 }));
      glazing(b, [[-4.6, 0.12, -0.2, -0.5, 2], [-4.3, 0.42, 0.08, -0.72, 2], [-3.6, 0.55, 0.42, -0.84, 2.1], [-2.55, 0.59, 0.78, -0.84, 2.3]], { rings: [-4.3, -3.9, -3.4, -2.9, -2.6], strings: [-0.9, -0.72, -0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54, 0.72, 0.9], arc: 0.98, r: 0.02, color: 0x4b5340 });
      glazing(b, [[-2.9, 0.4, 0.8, 0.4], [-2.3, 0.52, 1.24, 0.42, 2.6], [-1.5, 0.52, 1.3, 0.44, 2.6], [-0.7, 0.4, 1.05, 0.5, 2.2], [-0.4, 0.28, 0.86, 0.5]], { rings: [-2.3, -1.8, -1.3, -0.8], strings: [-0.7, -0.35, 0, 0.35, 0.7], color: 0x4b5340 });
      d.eye = [-0.2, 0.98, -2.1]; pilot(b, -0.24, 0.88, -1.95, 'lw'); pilot(b, 0.24, 0.84, -1.1, 'lw'); pilot(b, 0.1, -0.1, -3.4, 'lw');
      d.props = [];
      for (const s of [-1, 1]) {
        const x = s * 2.65;
        b.add(loft([[-3.2, 0.5, 0.58, -0.42, 2], [-2.9, 0.62, 0.7, -0.54, 2], [-2.0, 0.63, 0.7, -0.56, 2], [-1.2, 0.54, 0.58, -0.52, 2.1], [1.4, 0.36, 0.34, -0.42, 2], [3.4, 0.04, 0.16, 0.0, 2]], { seg: b.lod ? 12 : 28, rings: b.lod ? 10 : 28, x }), P.WING);
        b.plain(at(new T.CircleGeometry(0.47, 24), x, 0.08, -3.21, 0, Math.PI), 0x161614, 0.9, 0.2);
        if (!b.lod) for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; b.plain(at(cyl(0.075, 0.075, 0.24, 8), x + Math.cos(a) * 0.3, 0.08 + Math.sin(a) * 0.3, -3.22, 0, 0, a + Math.PI / 2), 0x4a4a48, 0.5, 0.6); }
        d.props.push([spinner(b, -3.2, 0.08, 0.2, 0.5, x), 1.7, 3]); gearAt(b, x, -0.35, -0.7, 1.75, 0.5);
      }
      mg(b, 0.2, 0.1, -4.2, -1); mg(b, 0, 1.15, -0.6, 1); mg(b, 0, -0.85, -1.2, 1); wheel2(b, 0, -0.2, 9.2);
      d.turrets = [[0, 1.25, -0.5, 1], [0, -0.95, -1.1, 1]]; d.bay = [0, -0.95, 0]; d.guns = [[0.2, 0.1, -5]];
    },
  },
};
export const AIRCRAFT = Object.keys(TYPES);

const wingY = (w, x, half, x0) => w(clamp((x - x0) / (half - x0), 0, 1)).y;
function wings(b, w, t) {
  const o = b.lod ? { stations: 9, pts: 5 } : { stations: 34, pts: 14 }, o2 = b.lod ? { stations: 5, pts: 4 } : { stations: 16, pts: 10 };
  for (const side of [1, -1]) { b.add(wing(w, { ...o, side }), P.WING); b.add(wing(t, { ...o2, side, symmetric: true }), P.WING); }
}
function fin(b, f) {
  const g = wing(f, { ...(b.lod ? { stations: 5, pts: 4 } : { stations: 18, pts: 10 }), vertical: true }); b.add(g, P.FIN);
}
function gun(b, x, y, z, r, len) { if (!b.lod) b.plain(at(cyl(r, r, len, 8), x, y, z - len / 2, Math.PI / 2), 0x1d1e20, 0.35, 0.85); }
function wgun(b, w, s, x, half, r, len) { const q = w(clamp((x - 0.3) / (half - 0.3), 0, 1)); gun(b, s * x, q.y, q.z + 0.14, r, len + 0.1); }
function mg(b, x, y, z, dir) { // hand-held machine gun: -1 forward, 1 aft, 0 right, 2 left
  if (b.lod) return;
  const g = [cyl(0.022, 0.022, 0.75, 8), at(cyl(0.04, 0.04, 0.4, 8), 0, -0.4, 0)];
  for (const q of g) { q.rotateX(-Math.PI / 2 * (dir === -1 || dir === 1 ? -dir : 0)); if (dir === 0 || dir === 2) q.rotateZ(dir ? Math.PI / 2 : -Math.PI / 2); b.plain(at(q, x + (dir === 0 ? 0.35 : dir === 2 ? -0.35 : 0), y, z + (Math.abs(dir) === 1 ? dir * 0.35 : 0)), 0x1a1b1d, 0.35, 0.85); }
}
function gearAt(b, x, y, z, len, r) {
  b.gear.push([rod([x, y, z + 0.1], [x, y - len + r, z], 0.06), 0x9aa09c, 0.35, 0.8], [rod([x, y, z + 0.9], [x, y - len + r + 0.2, z], 0.035), 0x7d8481, 0.4, 0.7]);
  wheel(b, x + 0.12, y - len + r, z, r, r * 0.55);
}
function gear(b, x, y, z, len, spread, r, tailZ, tailY, fwd = 0.1) {
  for (const s of [-1, 1]) {
    const a = [s * x, y, z + 0.1], c = [s * (x + spread * 0.5), y - len + r, z - fwd];
    b.gear.push([rod(a, c, 0.05), 0xa6aca8, 0.3, 0.8], [at(new T.BoxGeometry(0.03, len * 0.66, 0.36), lerp(a[0], c[0], 0.42) + s * 0.07, y - len * 0.36, z - fwd * 0.4, 0, 0, s * 0.12), 0xa9b8a4, 0.6, 0.1]);
    wheel(b, c[0] + s * 0.1, c[1], c[2], r, 0.17);
  }
  wheel2(b, 0, tailY - 0.25, tailZ);
}
function wheel2(b, x, y, z) { b.gear.push([rod([x, y + 0.3, z - 0.1], [x, y, z], 0.03), 0x9aa09c, 0.4, 0.7], [at(new T.TorusGeometry(0.1, 0.05, 6, 12), x, y - 0.02, z, 0, Math.PI / 2), 0x1c1c1c, 0.9, 0]); }
export function bombGeometry(len) {
  const pts = [[0, -0.5], [0.09, -0.46], [0.16, -0.32], [0.18, -0.1], [0.16, 0.12], [0.08, 0.36], [0.04, 0.46]].map(([r, y]) => new T.Vector2(r * len, y * len));
  const g = [at(new T.LatheGeometry(pts, 16), 0, 0, 0, Math.PI / 2)];
  for (let i = 0; i < 4; i++) { const f = new T.BoxGeometry(0.02 * len, 0.17 * len, 0.2 * len); f.translate(0, 0.1 * len, 0.4 * len); f.rotateZ(i * Math.PI / 2); g.push(f); }
  g.forEach((q) => { q.deleteAttribute('uv'); }); return T.mergeGeometries(g.map((q) => q.index ? q.toNonIndexed() : q));
}
function bomb(b, x, y, z, len) { b.plain(at(bombGeometry(len), x, y, z), 0x6b7a84, 0.5, 0.2); }

// --- assembly -------------------------------------------------------------------------

const geoCache = new Map();
function geometry(type, lod) {
  const key = type + lod; if (geoCache.has(key)) return geoCache.get(key);
  const spec = TYPES[type], b = new Builder(lod), d = { turrets: [], guns: [], bay: [0, -0.8, 0] };
  b.gear = [];
  b.add(loft(spec.fuse, { seg: lod ? 14 : 44, rings: lod ? 16 : 72 }), P.FUSE);
  spec.build(b, d);
  const solid = T.mergeGeometries(b.solid), glass = T.mergeGeometries(b.glass.map((g) => { g.deleteAttribute('uv'); return g; }));
  const gb = new Builder(lod); for (const [g, ...m] of b.gear) gb.plain(g, ...m);
  const out = { ...d, solid, glass, gear: gb.solid.length ? T.mergeGeometries(gb.solid) : null, spec };
  geoCache.set(key, out); return out;
}

let discTex, bladeGeo = new Map();
function propDisc() {
  if (discTex) return discTex;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const dx = (x - 127.5) / 127.5, dy = (y - 127.5) / 127.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx), i = (y * 256 + x) * 4;
    const smear = Math.pow(0.5 + 0.5 * Math.cos(a * 3), 4), tip = r > 0.93 && r < 0.985;
    im.data[i] = tip ? 220 : 26; im.data[i + 1] = tip ? 180 : 26; im.data[i + 2] = tip ? 40 : 28;
    im.data[i + 3] = r > 0.985 ? 0 : (tip ? 62 : 22 + 60 * smear * (0.4 + r * 0.5));
  }
  g.putImageData(im, 0, 0); discTex = new T.CanvasTexture(c); discTex.colorSpace = T.SRGBColorSpace; return discTex;
}
function blades(r, n) {
  const k = r + '/' + n; if (bladeGeo.has(k)) return bladeGeo.get(k);
  const parts = [];
  for (let i = 0; i < n; i++) { // a twisted, tapered paddle
    const p = new T.BoxGeometry(1, 1, 1, 1, 14, 1), a = p.attributes.position;
    for (let j = 0; j < a.count; j++) {
      const t = a.getY(j) + 0.5, c = 0.2 * Math.pow(Math.sin(Math.PI * clamp(t * 0.86 + 0.13, 0, 1)), 0.6) * (r / 1.65), tw = lerp(1.0, 0.32, t), x = a.getX(j) * c, z = a.getZ(j) * 0.05 * (1.2 - t);
      a.setXYZ(j, x * Math.cos(tw) - z * Math.sin(tw), 0.18 + t * (r - 0.18), x * Math.sin(tw) + z * Math.cos(tw));
    }
    p.rotateZ(i / n * TAU); p.computeVertexNormals(); p.deleteAttribute('uv'); parts.push(p);
  }
  const g = T.mergeGeometries(parts); bladeGeo.set(k, g); return g;
}

const glassMat = new T.MeshPhysicalMaterial({ color: 0xaec4c8, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.26, clearcoat: 1, clearcoatRoughness: 0.03, side: T.DoubleSide, depthWrite: false, envMapIntensity: 1.8 });
const bladeMat = new T.MeshStandardMaterial({ color: 0x15161a, roughness: 0.5, metalness: 0.3 });
const plainMat = () => makeSkin.plain();

/**
 * Builds an aircraft. Options: code (side letters), seed, boss, gear, lod
 * (0 full, 1 distant, 'auto' = switch by distance), yellowNose, scheme.
 */
export function makeAircraft(type, o = {}) {
  const root = new T.Group(), g0 = geometry(type, 0), spec = g0.spec, skin = makeSkin(type, spec, o);
  const near = new T.Group();
  const add = (parent, geo, mat, shadow = true) => { const m = new T.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = shadow; parent.add(m); return m; };
  const props = [];
  const fill = (parent, g) => {
    add(parent, g.solid, skin); const gl = add(parent, g.glass, glassMat, false); gl.renderOrder = 2;
    for (const [sp, r, n] of g.props) {
      const hub = new T.Group(); hub.position.set(sp.x, sp.y, sp.z); parent.add(hub);
      add(hub, sp.geo, new T.MeshStandardMaterial({ color: skin.userData.spinner, roughness: 0.4, metalness: 0.15 }));
      const bl = add(hub, blades(r, n), bladeMat); bl.position.z = -0.24; bl.visible = false;
      const disc = new T.Mesh(new T.CircleGeometry(r, 40), new T.MeshBasicMaterial({ map: propDisc(), transparent: true, side: T.DoubleSide, depthWrite: false, fog: true }));
      disc.position.z = -0.24; disc.renderOrder = 3; hub.add(disc); props.push({ hub, bl, disc, a: Math.random() * TAU });
    }
  };
  if (o.lod === 1) fill(root, geometry(type, 1));
  else if (o.lod === 0) { fill(near, g0); root.add(near); }
  else { const l = new T.LOD(); fill(near, g0); l.addLevel(near, 0); const far = new T.Group(); fill(far, geometry(type, 1)); l.addLevel(far, o.lodDistance ?? 190); root.add(l); }
  let gearMesh = null;
  if (g0.gear) { gearMesh = add(root, g0.gear, plainMat()); gearMesh.visible = !!o.gear; }
  return {
    root, type, span: spec.span, side: spec.side, data: g0, skin, gearHeight: spec.gearH,
    setGear(v) { if (gearMesh) gearMesh.visible = v; },
    /** rpm 0..1: slow blades below 0.25, a blurred disc above */
    spin(dt, rpm = 1) {
      for (const p of props) { p.a += dt * (rpm < 0.25 ? rpm * 60 : 23 + rpm * 9); p.hub.rotation.z = p.a; p.bl.visible = rpm < 0.4; p.disc.visible = rpm > 0.12; p.disc.material.opacity = clamp(rpm * 2.2, 0, 1); }
    },
    damage(v) { skin.userData.u.uDamage.value = v; },
    dispose() { skin.dispose(); },
  };
}
export const aircraftSpan = (t) => TYPES[t].span;
export { rng };
