// Things on the ground and at sea: trees and houses near the camera,
// airfields, radar stations, London's landmarks, ships, vehicles, guns and
// barrage balloons. Geometry is generated; colours are vertex colours.
import * as T from '../vendor/three.min.js';
import { TAU, clamp, hash2, lerp, rng } from '../util.js';
import { AIRFIELDS, LONDON, RADARS, height, thamesW, thamesZ, town, wood } from '../sim/world.js';
import { AIR } from './sky.js';

const M = {
  std: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02 }),
  metal: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 }),
};
export const sceneryMaterials = M;
/** Merges parts [geometry, colour, x, y, z, rx, ry, rz] into one geometry. */
export function assemble(parts) {
  const c = new T.Color(), m = new T.Matrix4(), e = new T.Euler(), q = new T.Quaternion(), one = new T.Vector3(1, 1, 1);
  return T.mergeGeometries(parts.map(([g, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => {
    const o = (g.index ? g.toNonIndexed() : g.clone()); o.deleteAttribute('uv'); o.deleteAttribute('uv1'); o.applyMatrix4(m.compose(new T.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one));
    const n = o.attributes.position.count, a = new Float32Array(n * 3); c.set(col); for (let i = 0; i < n; i++) { const k = 0.93 + 0.14 * hash2(i / 3 | 0, 7); a.set([c.r * k, c.g * k, c.b * k], i * 3); }
    o.setAttribute('color', new T.BufferAttribute(a, 3)); return o;
  }));
}
const B = (w, h, d) => new T.BoxGeometry(w, h, d), C = (a, b, h, s = 12, open) => new T.CylinderGeometry(a, b, h, s, 1, !!open), S = (r, a = 14, b = 10) => new T.SphereGeometry(r, a, b);
function gable(w, h, d) { const g = new T.BufferGeometry(), a = w / 2, c = d / 2; g.setAttribute('position', new T.Float32BufferAttribute([-a, 0, -c, 0, h, -c, a, 0, -c, -a, 0, c, a, 0, c, 0, h, c, -a, 0, -c, -a, 0, c, 0, h, c, -a, 0, -c, 0, h, c, 0, h, -c, a, 0, -c, 0, h, -c, 0, h, c, a, 0, -c, 0, h, c, a, 0, c], 3)); g.computeVertexNormals(); return g; }
function strut(a, b, r = 0.2) { const A = new T.Vector3(...a), v = new T.Vector3(...b).sub(A), g = B(r, v.length(), r); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize())); g.translate(...A.addScaledVector(v, 0.5).toArray()); return g; }
const once = (f) => { let v; return () => v || (v = f()); };

// --- instanced countryside -------------------------------------------------------
const treeGeo = once(() => { // clumped crowns over a trunk; [near, far] per kind
  const mk = (seed, sx, sy, d) => { const p = [[C(0.35, 0.55, 3.4, d ? 5 : 3), 0x3a2c1e, 0, 1.7, 0]], r = rng(seed); for (let i = 0; i < 4; i++) { const g = new T.IcosahedronGeometry(2.6 + r() * 1.3, d), a = g.attributes.position; for (let k = 0; k < a.count; k++) { const q = 0.82 + 0.36 * hash2(Math.round(a.getX(k) * 9) + i * 7, Math.round(a.getY(k) * 9 + a.getZ(k) * 31)); a.setXYZ(k, a.getX(k) * q * sx, a.getY(k) * q * sy, a.getZ(k) * q * sx); } { const nn = g.attributes.normal; for (let k = 0; k < a.count; k++) { const x = a.getX(k), y = a.getY(k) + 0.6, z = a.getZ(k), l = Math.hypot(x, y, z) || 1, w = (hash2(Math.round(x * 9), Math.round(y * 9 + z * 31)) - 0.5) * 0.5; nn.setXYZ(k, x / l + w, y / l + w * 0.4, z / l - w); } } const at = [(r() - 0.5) * 4, 5 + r() * 4 * sy, (r() - 0.5) * 4]; if (d || i < 2) p.push([g, [0x3c5a22, 0x446428, 0x35521f, 0x4f6d2c][i], ...at]); } return assemble(p); };
  return [[mk(3, 1, 0.9, 1), mk(3, 1.25, 1.05, 0)], [mk(8, 0.75, 1.35, 1), mk(8, 0.95, 1.5, 0)]];
});
const houseGeo = once(() => [
  assemble([[B(9, 5.4, 7), 0x8a5a44, 0, 2.7, 0], [gable(9.8, 3.6, 7.8), 0x5b3a2c, 0, 5.4, 0], [B(1, 2.6, 1), 0x6d4434, 3, 8, 1], [B(1.2, 2.1, 0.1), 0x2d3a2c, 0, 1.1, 3.55], [B(1.4, 1.2, 0.1), 0x9fb0b8, -2.8, 1.7, 3.55], [B(1.4, 1.2, 0.1), 0x9fb0b8, 2.8, 1.7, 3.55], [B(1.4, 1.2, 0.1), 0x9fb0b8, -2.8, 4.2, 3.55], [B(1.4, 1.2, 0.1), 0x9fb0b8, 2.8, 4.2, 3.55]]),
  assemble([[B(26, 6.2, 8), 0x7d5342, 0, 3.1, 0], [gable(8.6, 3.2, 26.4).rotateY(Math.PI / 2), 0x4a4a4d, 0, 6.2, 0], ...[-9, -3, 3, 9].flatMap((x) => [[B(0.9, 2.4, 0.9), 0x63402f, x + 1.5, 8.8, 0], [B(1.3, 1.3, 0.1), 0xa7b4b8, x, 2, 4.05], [B(1.3, 1.3, 0.1), 0xa7b4b8, x, 4.7, 4.05]])]),
  assemble([[B(12, 4.4, 8), 0xb9ac8d, 0, 2.2, 0], [gable(13, 5, 9), 0x6b5a3a, 0, 4.4, 0], [B(1.1, 4, 1.1), 0x7a5a48, -4, 8, 0]]),
]);

/** Trees and houses round the camera: cells of placements, of which the
 *  visible ones are copied into the instance buffers a few times a second. */
export class Countryside {
  constructor(scene, q) {
    this.cell = 420; this.R = Math.round(5 + 2.5 * q.view); this.k = q.trees; this.cells = new Map(); this.queue = []; this.tick = 0;
    const cap = Math.round(8000 * q.trees) + 600, T0 = treeGeo(), H = houseGeo(), sh = q.shadow > 0;
    this.kinds = [T0[0], T0[1], [H[0], H[0]], [H[1], H[1]], [H[2], H[2]]].map(([a, b], i) => ({ near: this.inst(scene, a, i < 2 ? 1500 : 260, sh), far: this.inst(scene, b, i < 2 ? cap : 900, false) }));
    this.m = new T.Matrix4(); this.q = new T.Quaternion(); this.up = new T.Vector3(0, 1, 0); this.f = new T.Frustum(); this.s = new T.Sphere(new T.Vector3(), 330); this.pv = new T.Matrix4();
  }
  inst(scene, g, n, shadow) { const m = new T.InstancedMesh(g, M.std, n); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(m); return m; }
  put(kind, x, y, z, rot, s, list) { this.m.compose(new T.Vector3(x, y, z), this.q.setFromAxisAngle(this.up, rot), new T.Vector3(s, s, s)); list.push([kind, this.m.toArray(new Float32Array(16))]); }
  fill(cx, cz) {
    const s = this.cell, r = rng((cx * 7349) ^ (cz * 9151)), list = [], X = cx * s, Z = cz * s, k = this.k, T0 = town(X, Z), W = wood(X, Z);
    if (T0 > 0.3) for (let i = 0; i < 30 * T0; i++) { const x = X + (r() - 0.5) * s, z = Z + (r() - 0.5) * s, h = height(x, z); if (h > 4 && Math.hypot(x - LONDON.x, z - LONDON.z) > 2900) this.put(r() < 0.55 ? 3 : 2, x, h - 0.3, z, 0.34 + (r() < 0.5 ? 0 : Math.PI / 2), 0.85 + r() * 0.4, list); }
    const n = W > 0.2 ? 270 * W : 15;
    for (let i = 0; i < n * k; i++) { const x = X + (r() - 0.5) * s, z = Z + (r() - 0.5) * s, h = height(x, z); if (h < 7 || airfieldAt(x, z) || (T0 > 0.6 && r() < 0.6)) continue; this.put(r() < 0.7 ? 0 : 1, x, h - 0.4, z, r() * TAU, (W > 0.2 ? 1 : 0.85) + r() * 0.75, list); }
    if (T0 < 0.2 && W < 0.1 && r() < 0.24) { const x = X + (r() - 0.5) * s, z = Z + (r() - 0.5) * s, h = height(x, z), a = r() * TAU; if (h > 8 && !airfieldAt(x, z)) { this.put(2, x, h - 0.2, z, a, 1, list); this.put(4, x + 22, height(x + 22, z + 8) - 0.2, z + 8, a + 1.57, 1.1, list); } }
    return list;
  }
  /** cams: the cameras drawn this frame */
  update(cams, budget = 5) {
    const c0 = cams[0].position, s = this.cell, cx = Math.round(c0.x / s), cz = Math.round(c0.z / s), R = this.R;
    if (c0.y > 1700) { for (const k of this.kinds) k.near.count = k.far.count = 0; return; }
    if (cx !== this.cx || cz !== this.cz) {
      this.cx = cx; this.cz = cz; for (const [k, v] of this.cells) if (Math.hypot(v.x - cx, v.z - cz) > R + 1.5) this.cells.delete(k);
      this.queue = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R && !this.cells.has(`${cx + i},${cz + j}`)) this.queue.push([cx + i, cz + j, i * i + j * j]);
      this.queue.sort((a, b) => b[2] - a[2]);
    }
    for (let i = 0; i < budget && this.queue.length; i++) { const [x, z] = this.queue.pop(); this.cells.set(`${x},${z}`, { x, z, y: Math.max(0, height(x * s, z * s)), l: this.fill(x, z) }); }
    if (this.tick-- > 0 && budget < 99) return; this.tick = 6;
    for (const k of this.kinds) k.near.count = k.far.count = 0;
    const seen = new Set();
    for (const cam of cams) {
      this.f.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (const c of this.cells.values()) {
        if (seen.has(c)) continue; this.s.center.set(c.x * s, c.y, c.z * s); if (!this.f.intersectsSphere(this.s)) continue; seen.add(c);
        const near = this.s.center.distanceTo(cam.position) < 480; for (const [kind, m] of c.l) { const K = this.kinds[kind]; let I = near ? K.near : K.far; if (I.count >= I.instanceMatrix.count) I = K.far; if (I.count < I.instanceMatrix.count) I.instanceMatrix.array.set(m, 16 * I.count++); }
      }
    }
    for (const k of this.kinds) for (const I of [k.near, k.far]) { I.instanceMatrix.clearUpdateRanges(); I.instanceMatrix.addUpdateRange(0, I.count * 16); I.instanceMatrix.needsUpdate = true; }
  }
}
const airfieldAt = (x, z) => AIRFIELDS.some((a) => Math.hypot(x - a.x, z - a.z) < 820) || RADARS.some((a) => Math.hypot(x - a.x, z - a.z) < 260);

// --- models ------------------------------------------------------------------------------
const hangar = (w = 44, h = 15, d = 60) => { const p = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI, b = (i + 1) / 12 * Math.PI, m = (a + b) / 2, L = Math.hypot(w / 2 * (Math.cos(a) - Math.cos(b)), h * (Math.sin(b) - Math.sin(a))); p.push([B(L * 1.03, 0.6, d), i % 2 ? 0x4c5538 : 0x64583c, Math.cos(m) * w / 2, Math.sin(m) * h, 0, 0, 0, Math.atan2(h * (Math.sin(b) - Math.sin(a)), w / 2 * (Math.cos(b) - Math.cos(a)))]); } p.push([B(w * 0.86, h * 0.74, 0.5), 0x3a4132, 0, h * 0.37, d / 2 - 2], [B(w * 0.8, h * 0.85, 0.5), 0x3a4132, 0, h * 0.4, -d / 2 + 1]); for (let i = -4; i <= 4; i++) p.push([B(0.4, h * 0.74, 0.7), 0x2b3026, i * w * 0.095, h * 0.37, d / 2 - 1.8]); return p; };
const hut = (w, d, col = 0x5d5340) => [[B(w, 3, d), col, 0, 1.5, 0], [gable(w + 0.8, 2, d + 0.8), 0x3d3f38, 0, 3, 0], [B(1, 2.1, 0.1), 0x2c2f28, 0, 1.05, d / 2 + 0.05], [B(1.3, 1, 0.1), 0x9db0b8, w * 0.3, 1.8, d / 2 + 0.05], [B(1.3, 1, 0.1), 0x9db0b8, -w * 0.3, 1.8, d / 2 + 0.05]];
const shift = (parts, x, y, z, ry = 0) => parts.map(([g, c, a = 0, b = 0, d = 0, rx = 0, r2 = 0, rz = 0]) => { const s = Math.sin(ry), k = Math.cos(ry); const q = g.clone(); if (rz) q.rotateZ(rz); if (r2) q.rotateY(r2); if (rx) q.rotateX(rx); q.translate(a, b, d); q.rotateY(ry); return [q, c, x, y, z]; });
const truckParts = (col = 0x4d5238) => [[B(2.3, 1.9, 4.2), col, 0, 2.2, 1.2], [B(2.2, 1.5, 1.7), col, 0, 1.8, -1.9], [B(1.9, 1, 1.4), col, 0, 1.3, -3.2], [B(2, 0.7, 0.1), 0x9db0b8, 0, 2.2, -2.78], ...[-2.8, 0.4, 2.2].flatMap((z) => [-1, 1].map((s) => [C(0.55, 0.55, 0.4, 10), 0x1c1c1a, s * 1.1, 0.55, z, 0, 0, Math.PI / 2]))];
const lattice = (h, w, col) => { const p = [], n = 9; for (let i = 0; i < n; i++) { const y0 = h * i / n, y1 = h * (i + 1) / n, a = lerp(w, w * 0.22, i / n) / 2, b = lerp(w, w * 0.22, (i + 1) / n) / 2; for (let k = 0; k < 4; k++) { const A = [[-1, -1], [1, -1], [1, 1], [-1, 1]][k], D = [[-1, -1], [1, -1], [1, 1], [-1, 1]][(k + 1) % 4]; p.push([strut([A[0] * a, y0, A[1] * a], [A[0] * b, y1, A[1] * b], 0.55), col], [strut([A[0] * a, y0, A[1] * a], [D[0] * b, y1, D[1] * b], 0.26), col], [strut([D[0] * a, y0, D[1] * a], [A[0] * b, y1, A[1] * b], 0.26), col], [strut([A[0] * b, y1, A[1] * b], [D[0] * b, y1, D[1] * b], 0.26), col]); } } for (const y of [0.3, 0.6, 0.93]) p.push([B(w * 0.95, 0.5, 2), col, 0, h * y, 0], [B(2, 0.5, w * 0.95), col, 0, h * y, 0]); return p; };
function hull(L, W, H, col, deck) { // lofted ship hull, bow towards -z
  const g = new T.BufferGeometry(), p = [], n = 16; const sec = (t) => { const b = t < 0.32 ? Math.pow(t / 0.32, 0.6) : t > 0.86 ? 1 - Math.pow((t - 0.86) / 0.14, 2) * 0.4 : 1, sh = H * (1 + 0.35 * Math.pow(1 - t, 3) + 0.1 * t * t); return [b * W / 2, sh, (t - 0.5) * L]; };
  for (let i = 0; i < n; i++) { const a = sec(i / n), b = sec((i + 1) / n); for (const s of [-1, 1]) { const q = [[s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]], [s * b[0] * 0.8, -1.5, b[2]], [s * a[0] * 0.8, -1.5, a[2]]]; (s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).forEach((k) => p.push(...q[k])); } }
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); g.userData.smooth = true;
  const d = new T.BufferGeometry(), q = []; for (let i = 0; i < n; i++) { const a = sec(i / n), b = sec((i + 1) / n); q.push(-a[0], a[1] - 0.6, a[2], -b[0], b[1] - 0.6, b[2], a[0], a[1] - 0.6, a[2], a[0], a[1] - 0.6, a[2], -b[0], b[1] - 0.6, b[2], b[0], b[1] - 0.6, b[2]); } d.setAttribute('position', new T.Float32BufferAttribute(q, 3)); d.computeVertexNormals();
  const e = sec(1); return [[g, col], [d, deck], [B(e[0] * 1.9, e[1] + 1.5, 0.4), col, 0, (e[1] - 1.5) / 2, L / 2]];
}
const turretParts = (s = 1, n = 1, col = 0x7f8a90) => [[C(1.9 * s, 2.1 * s, 0.6 * s, 14), col, 0, 0.3 * s, 0], [B(2.8 * s, 1.7 * s, 2.4 * s), col, 0, 1.3 * s, 0.4 * s], ...(n > 1 ? [-0.6, 0.6] : [0]).map((x) => [C(0.16 * s, 0.2 * s, 5 * s, 8), 0x4b5256, x * s, 1.6 * s, -3 * s, -Math.PI / 2 - 0.12])];

export const MODELS = {
  hangar: once(() => assemble(hangar())), hut: once(() => assemble(hut(8, 20))), truck: once(() => assemble(truckParts())),
  tower: once(() => assemble([[B(10, 7, 9), 0xc9c3ae, 0, 3.5, 0], [B(12, 0.5, 11), 0x8b8674, 0, 7.2, 0], [B(5, 2.6, 4.4), 0x9db0b8, 0, 8.8, 0], [B(5.6, 0.4, 5), 0x4c4f45, 0, 10.2, 0], ...[-3.2, 0, 3.2].map((x) => [B(1.8, 1.6, 0.1), 0x7d95a0, x, 4.6, 4.55]), [C(0.06, 0.06, 6, 5), 0xdddddd, 0, 13, 0]])),
  radar: once(() => assemble([...lattice(108, 20, 0x59605c)])),
  receiver: once(() => assemble([...lattice(72, 13, 0x7a5f40)])),
  bunker: once(() => assemble([[B(18, 5, 13), 0x8d8a7b, 0, 2.2, 0], [B(20, 1, 15), 0x5b6a3c, 0, 5, 0], [B(2.4, 2.4, 0.4), 0x34382f, 0, 1.4, 6.6]])),
  fuel: once(() => assemble([[C(7, 7, 8, 26), 0x8f958c, 0, 4, 0], [new T.ConeGeometry(7.2, 1.6, 26), 0x7b817a, 0, 8.8, 0], [C(7.1, 7.1, 0.3, 26), 0x5c625b, 0, 2.6, 0], [C(7.1, 7.1, 0.3, 26), 0x5c625b, 0, 5.4, 0]])),
  flak: once(() => assemble([...Array.from({ length: 11 }, (_, i) => { const a = i / 11 * TAU * 0.9; return [B(1.9, 1, 0.8), 0x9a8a62, Math.sin(a) * 3.6, 0.5, Math.cos(a) * 3.6, 0, a]; }), [C(1.1, 1.4, 0.8, 10), 0x4a5038, 0, 0.6, 0], [B(1, 1.3, 1.2), 0x4a5038, 0, 1.6, 0], [C(0.13, 0.17, 5.4, 8), 0x3a3f36, 0, 3.4, -1.3, -0.75], [B(1.9, 1.3, 0.12), 0x4a5038, 0, 1.9, -0.8, -0.3]])),
  house: once(() => houseGeo()[0]), factory: once(() => assemble([[B(60, 14, 34), 0x7d5342, 0, 7, 0], ...[-24, -12, 0, 12, 24].map((x) => [gable(12, 6, 34), 0x4e5054, x, 14, 0]), ...[-20, 0, 20].flatMap((x) => [[C(1.5, 2.3, 38, 14), 0x8a5a46, x, 19, 21], [C(1.7, 1.7, 1.4, 14), 0x3a2f2a, x, 37, 21]]), ...Array.from({ length: 9 }, (_, i) => [B(4, 6, 0.3), 0x8ea2aa, -24 + i * 6, 7, 17.1])])),
  crane: once(() => assemble([[strut([-4, 0, -4], [-2, 16, -2], 0.6), 0x39423f], [strut([4, 0, -4], [2, 16, -2], 0.6), 0x39423f], [strut([4, 0, 4], [2, 16, 2], 0.6), 0x39423f], [strut([-4, 0, 4], [-2, 16, 2], 0.6), 0x39423f], [B(5, 4, 5), 0x4d5752, 0, 18, 0], [strut([0, 19, -2], [0, 34, -20], 0.8), 0x39423f], [strut([0, 21, 2], [0, 34, -20], 0.25), 0x222222]])),
  balloon: once(() => { const g = S(1, 26, 18); g.scale(4.6, 4.9, 10); const p = [[g, 0xb9bdb8, 0, 0, 0]]; for (const a of [0, 2.1, -2.1]) { const f = S(1, 14, 10); f.scale(1.5, 4.2, 3.6); f.translate(0, 4.2, 0); f.rotateZ(a); p.push([f, 0xa9aea9, 0, 0, 8]); } for (let i = -3; i <= 3; i++) p.push([new T.TorusGeometry(4.75 * Math.sqrt(1 - (i / 4) ** 2), 0.08, 4, 26), 0x8d938e, 0, 0, i * 2.5]); return assemble(p); }),
  freighter: once(() => assemble([...hull(96, 14, 6, 0x34393b, 0x7a6a4c), [B(11, 5, 14), 0xcfc5a4, 0, 8.4, 6], [B(9, 3, 8), 0xcfc5a4, 0, 12.2, 4], [B(8.4, 1.2, 0.2), 0x30383c, 0, 12.6, -0.1], [C(1.9, 2.1, 9, 16), 0x8a2f22, 0, 15, 9], [C(1.95, 1.95, 1.6, 16), 0x191919, 0, 19.4, 9], ...[-30, -12, 28].flatMap((z) => [[C(0.3, 0.45, 18, 8), 0x9a8a5e, 0, 14, z], [strut([0, 8, z], [4, 15, z - 9], 0.35), 0x9a8a5e], [strut([0, 8, z], [-4, 15, z + 9], 0.35), 0x9a8a5e], [B(7, 1.2, 8), 0x5c5038, 0, 6.6, z + 7]]), ...turretParts(0.9, 1, 0x7f8a90).map((q) => { const o = [...q]; o[3] = (o[3] || 0) + 7; o[4] = (o[4] || 0) + 40; return o; }), [B(1.4, 1, 6), 0xd8d2bd, 5.4, 11, 9], [B(1.4, 1, 6), 0xd8d2bd, -5.4, 11, 9]])),
  destroyer: once(() => assemble([...hull(104, 11, 5.4, 0x7f8a90, 0x626a66), [B(8, 4, 15), 0x8a959b, 0, 7.4, -18], [B(7, 3, 8), 0x8a959b, 0, 10.8, -20], [B(6.8, 1, 0.2), 0x2c3438, 0, 11.4, -24.1], ...[-4, 10].flatMap((z) => [[C(1.7, 2.1, 9, 16), 0x7a858b, 0, 9, z, 0.12], [C(1.75, 1.75, 1, 16), 0x1b1b1b, 0, 13.6, z + 0.5, 0.12]]), [C(0.25, 0.4, 20, 8), 0x6f7a80, 0, 20, -14], [B(6, 0.25, 0.25), 0x6f7a80, 0, 24, -14], ...[[-38, 1, 0], [-31, 1, 1.9], [34, -1, 0], [27, -1, 1.9]].flatMap(([z, d, y]) => shift(turretParts(1, 2), 0, 5.4 + y, z, d > 0 ? 0 : Math.PI)), [B(5, 1.2, 8), 0x6d777c, 0, 6.4, 18], ...[0, 1, 2].map((i) => [C(0.4, 0.4, 7, 10), 0x555e63, -1 + i, 7.4, 18, Math.PI / 2])])),
  eboat: once(() => assemble([...hull(34, 5.4, 2.8, 0xb9bfc0, 0x7e8486), [B(3, 1.8, 6), 0xaab1b3, 0, 3.6, -2], [B(2.8, 0.6, 0.15), 0x2c3438, 0, 4, -5.05], [C(0.4, 0.4, 6, 10), 0x6b7376, 1.8, 3, -7, Math.PI / 2], [C(0.4, 0.4, 6, 10), 0x6b7376, -1.8, 3, -7, Math.PI / 2], [C(0.08, 0.12, 6, 6), 0x7e8486, 0, 7, 0], ...shift(turretParts(0.42, 1), 0, 2.6, 11, Math.PI)])),
  loco: once(() => assemble([[C(1.35, 1.35, 8, 18), 0x22362a, 0, 2.6, -1, Math.PI / 2], [B(2.7, 3, 3), 0x22362a, 0, 3, 4.4], [B(2.9, 0.25, 3.8), 0x1a1a1a, 0, 4.6, 4.4], [C(0.35, 0.45, 1.3, 12), 0x151515, 0, 4.3, -4], [S(0.6), 0xa88a3a, 0, 4, -0.5], ...[-3.4, -1.2, 1, 3.4].flatMap((z) => [-1, 1].map((s) => [C(0.85, 0.85, 0.25, 16), 0x5c1f1a, s * 1.2, 0.95, z, 0, 0, Math.PI / 2])), [B(2.6, 2, 5), 0x22362a, 0, 2.2, 9.2]])),
  wagon: once(() => assemble([[B(2.7, 2.6, 7.6), 0x5e4a33, 0, 2.6, 0], [B(2.9, 0.3, 8), 0x33302a, 0, 4, 0], ...[-2.6, 2.6].flatMap((z) => [-1, 1].map((s) => [C(0.5, 0.5, 0.2, 12), 0x222222, s * 1.1, 0.6, z, 0, 0, Math.PI / 2]))])),
  railgun: once(() => assemble([[B(3.6, 2, 26), 0x4c5148, 0, 2.6, 0], ...Array.from({ length: 10 }, (_, i) => i).flatMap((i) => [-1, 1].map((s) => [C(0.6, 0.6, 0.3, 12), 0x202020, s * 1.4, 0.7, -11.5 + i * 2.55, 0, 0, Math.PI / 2])), [B(3.2, 3.4, 7), 0x565c50, 0, 5, 3], [C(0.55, 0.95, 28, 18), 0x4a4f48, 0, 12, -9, -0.95], [C(1.25, 1.25, 8, 18), 0x565c50, 0, 6.2, 2, -0.95], [C(0.7, 0.7, 1.2, 16), 0x2c302a, 0, 20.4, -20.5, -0.95], [B(3.4, 2.4, 0.3), 0x565c50, 0, 5, -13]])),
  parked_raf: once(() => null), parked_lw: once(() => null),
  sandbags: once(() => assemble(Array.from({ length: 22 }, (_, i) => { const a = i / 22 * TAU * 0.78 + 0.7; return [B(2.6, 2, 1.4), i % 2 ? 0x8f8059 : 0x9a8a62, Math.sin(a) * 9, 1, Math.cos(a) * 9, 0, a]; }))),
  jeep: once(() => assemble(truckParts(0x5b5a44))),
};

// buildings with procedural windows (city blocks)
M.city = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }); M.city.customProgramCacheKey = () => 'city';
{ const f = M.city.onBeforeCompile; M.city.onBeforeCompile = function (s, r) { f.call(this, s, r); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO,vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=position;vON=normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO,vON;').replace('#include <color_fragment>', `#include <color_fragment>
{if(abs(vON.y)<.3){vec2 w=vec2(abs(vON.x)>.5?vO.z:vO.x,vO.y)/vec2(3.1,3.9);vec2 k=fwidth(w);vec2 g=fract(w);vec2 a=smoothstep(vec2(.24,.2)-k,vec2(.24,.2)+k,g)*(1.-smoothstep(vec2(.74,.72)-k,vec2(.74,.72)+k,g));float m=a.x*a.y*step(.9,w.y);float far=clamp(max(k.x,k.y)*1.6-.4,0.,1.);m=mix(m,.27,far);float gl=fract(sin(dot(floor(w),vec2(12.98,78.23)))*4375.5);diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.12*step(g.y,.08)*(1.-far)),mix(vec3(.07,.085,.1),vec3(.2,.24,.27),gl),m);}
else if(vON.y>.95)diffuseColor.rgb*=.72;}`); }; }

export const LANDMARKS = {
  /** St Paul's cathedral */
  stpauls: once(() => { const s = 0xc9c5b8, d = 0x8d949a, p = [[B(38, 28, 150), s, 0, 14, 0], [B(76, 28, 36), s, 0, 14, 10], [gable(38, 8, 150), d, 0, 28, 0], [gable(36, 8, 76).rotateY(Math.PI / 2), d, 0, 28, 10], [C(19, 20, 26, 32), s, 0, 41, 10], [C(17, 17, 6, 32), s, 0, 57, 10]]; for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; p.push([C(0.9, 0.9, 16, 8), 0xdad6ca, Math.cos(a) * 20.5, 44, 10 + Math.sin(a) * 20.5]); } p.push([C(21.5, 21.5, 1.6, 32), s, 0, 53, 10]); const dome = new T.SphereGeometry(17, 32, 16, 0, TAU, 0, Math.PI / 2); dome.scale(1, 1.15, 1); p.push([dome, d, 0, 60, 10], [C(3, 3.6, 9, 14), s, 0, 83, 10], [S(2), 0xc9a24a, 0, 89.5, 10], [B(0.5, 6, 0.5), 0xc9a24a, 0, 93, 10], [B(3, 0.5, 0.5), 0xc9a24a, 0, 94, 10]); for (const x of [-15, 15]) p.push([B(11, 40, 11), s, x, 20, 76], [C(4.4, 5.2, 16, 12), s, x, 48, 76], [new T.ConeGeometry(4.6, 9, 12), d, x, 60.5, 76]); for (let i = -4; i <= 4; i++) p.push([C(1.1, 1.1, 16, 10), 0xdad6ca, i * 3.6, 9, 80]); p.push([gable(34, 7, 6), s, 0, 17, 80]); return assemble(p); }),
  /** Tower Bridge, spanning x */
  towerbridge: once(() => { const s = 0xb6ab93, m = 0x5d7f8f, p = []; for (const x of [-38, 38]) { p.push([B(20, 9, 30), 0x8f8878, x, 3, 0], [B(14, 48, 16), s, x, 32, 0]); for (const a of [-1, 1]) for (const b of [-1, 1]) p.push([C(2, 2, 54, 8), s, x + a * 7, 34, b * 8], [new T.ConeGeometry(2.4, 10, 8), 0x6b7a86, x + a * 7, 66, b * 8]); const r = new T.ConeGeometry(11, 17, 4); r.rotateY(Math.PI / 4); p.push([r, 0x6b7a86, x, 64.5, 0]); for (const y of [22, 32, 42, 51]) p.push([B(14.3, 3.4, 9), 0x3c4448, x, y, 0], [B(8, 3.4, 16.3), 0x3c4448, x, y, 0]); } for (const z of [-5, 5]) { p.push([B(64, 3, 2.4), m, 0, 47, z]); for (let i = -5; i < 5; i++) p.push([strut([i * 6.2, 46, z], [(i + 1) * 6.2, 49, z], 0.5), m]); } p.push([B(62, 1.8, 15), 0x55524a, 0, 10, 0], [B(90, 1.8, 15), 0x55524a, -92, 10, 0], [B(90, 1.8, 15), 0x55524a, 92, 10, 0]); for (const s2 of [-1, 1]) { for (const z of [-7, 7]) for (let i = 0; i < 10; i++) { const f = (t) => [s2 * (46 + t * 84), 12 + 34 * (1 - t) ** 2, z], a = f(i / 10), b = f((i + 1) / 10); p.push([strut(a, b, 1), m], [strut(b, [b[0], 10, z], 0.3), m]); } p.push([B(9, 26, 16), s, s2 * 134, 13, 0]); } return assemble(p); }),
  /** Palace of Westminster and the clock tower */
  westminster: once(() => { const s = 0xb39f70, p = [[B(30, 22, 190), s, 0, 11, 0], [gable(26, 7, 190), 0x55606a, 0, 22, 0]]; for (let i = 0; i < 20; i++) p.push([B(31.5, 24, 1.4), 0xbfae82, 0, 12, -92 + i * 9.7], [new T.ConeGeometry(1.1, 5, 4), s, 15.4, 27, -92 + i * 9.7], [new T.ConeGeometry(1.1, 5, 4), s, -15.4, 27, -92 + i * 9.7]); p.push([B(13, 70, 13), s, 0, 35, -106], [B(14.6, 15, 14.6), 0xc7b684, 0, 70, -106]); for (const [x, z, r] of [[7.4, -106, 1], [-7.4, -106, 1], [0, -98.6, 0], [0, -113.4, 0]]) p.push([C(4.7, 4.7, 0.3, 24), 0xf0ecd9, x, 70, z, r ? 0 : Math.PI / 2, 0, r ? Math.PI / 2 : 0]); const c = new T.ConeGeometry(9.6, 21, 4); c.rotateY(Math.PI / 4); p.push([c, 0x4d5a62, 0, 88, -106], [B(22, 86, 22), s, 0, 43, 96]); for (const a of [-1, 1]) for (const b of [-1, 1]) p.push([C(2, 2, 98, 8), s, a * 11, 49, 96 + b * 11]); return assemble(p); }),
  /** a random city block with streets */
  block: (seed) => { const r = rng(seed), p = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const w = 22 + r() * 14, d = 20 + r() * 12, h = 14 + r() * 22, x = (i - 1.5) * 42, z = (j - 1.5) * 38; if (r() < 0.6) { p.push([B(w, h, d), r.pick([0x8a857a, 0x6f4f44, 0x9c9484, 0x6b6963, 0x80685a]), x, h / 2, z]); if (r() < 0.6) p.push([B(w * 0.3, 3, d * 0.3), 0x4e4b46, x + w * 0.2, h + 1.5, z]); if (r() < 0.4) p.push([gable(w * 0.98, 4, d * 0.98), 0x44464a, x, h, z]); } else { p.push([B(w, h * 0.6, d), 0x6b4a40, x, h * 0.3, z], [gable(w, 6, d), 0x44464a, x, h * 0.6, z], [B(1.6, 6, 1.6), 0x5f4030, x + w * 0.3, h * 0.6 + 5, z]); } } return assemble(p); },
};

/** Close-up detail for mown grass: clumps and blades that fade with distance. */
function turf(s) {
  Object.assign(s.uniforms, AIR);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=position.xy;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vT;
float th(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float tn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(th(i),th(i+vec2(1,0)),f.x),mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x),f.y);}`)
    .replace('#include <map_fragment>', `#include <map_fragment>
{float px=length(fwidth(vT));float a=clamp(1.3-px*1.1,0.,1.),b=clamp(1.2-px*7.,0.,1.),c=clamp(1.2-px*30.,0.,1.);
float q=1.+(tn(vT*.9)-.5)*.45*a+(tn(vT*5.3)-.5)*.5*b+(tn(vT*vec2(41.,17.)+tn(vT*9.)*3.)-.5)*.6*c;diffuseColor.rgb*=q;
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.35,1.12,.7),smoothstep(.55,.8,tn(vT*.37+7.))*.5*a);}`);
}
/** Grass blades that follow the camera over a level field (film scenes). */
export function makeGrass(count, R = 26) {
  const g = new T.InstancedBufferGeometry(), pos = [], idx = [], nB = 5;
  for (let b = 0; b < nB; b++) { const a = b * 2.4 + 0.3, r = 0.03 + 0.05 * hash2(b, 4), x = Math.cos(a) * r, z = Math.sin(a) * r, lx = Math.cos(a) * 0.07, lz = Math.sin(a) * 0.07, h = 0.65 + 0.35 * hash2(b, 9), wx = -Math.sin(a) * 0.007, wz = Math.cos(a) * 0.007, o = pos.length / 3; pos.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + lx * 0.4 - wx * 0.7, h * 0.6, z + lz * 0.4 - wz * 0.7, x + lx * 0.4 + wx * 0.7, h * 0.6, z + lz * 0.4 + wz * 0.7, x + lx, h, z + lz); idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  const o = new Float32Array(count * 4); for (let i = 0; i < count; i++) o.set([hash2(i, 1), hash2(i, 2), hash2(i, 3), hash2(i, 5)], i * 4); g.setAttribute('aO', new T.InstancedBufferAttribute(o, 4)); g.instanceCount = count;
  const m = new T.MeshStandardMaterial({ roughness: 0.9, side: T.DoubleSide }), uB = { value: new T.Vector2() }; m.customProgramCacheKey = () => 'grass';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, AIR, { uB });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aO;uniform vec2 uB;uniform float uTime;varying vec3 vG;`).replace('#include <begin_vertex>', `
vec2 gp=mod(aO.xy*${R.toFixed(1)}-uB+${(R / 2).toFixed(1)},${R.toFixed(1)})-${(R / 2).toFixed(1)};float gf=1.-smoothstep(${(R * 0.3).toFixed(1)},${(R * 0.5).toFixed(1)},length(gp));
float ga=aO.z*6.283,gh=(.05+.1*aO.w*aO.w)*gf;vec2 gx=mat2(cos(ga),sin(ga),-sin(ga),cos(ga))*position.xz;
float gw=sin(uTime*2.1+(gp.x+uB.x)*.5+aO.z*2.)*.022*position.y*position.y;vec3 transformed=vec3(gp.x+gx.x+gw,position.y*gh,gp.y+gx.y+gw*.6);
vG=mix(vec3(.075,.1,.03),mix(vec3(.17,.215,.065),vec3(.33,.3,.12),aO.z*aO.z*.8),position.y);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb=vG;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);');
  };
  const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true;
  return { mesh, follow(cam, y) { const x = Math.round(cam.x), z = Math.round(cam.z); mesh.position.set(x, y, z); uB.value.set(((x % R) + R) % R, ((z % R) + R) % R); } };
}

/** Static scenery of the map: airfields, radar stations and London. Each site
 *  is one merged mesh, hidden when far away. */
export function buildStatic(scene, q, { makeAircraft } = {}) {
  const root = new T.Group(); scene.add(root); const sites = [];
  const site = (x, z, far = 9000) => { const s = { g: new T.Group(), parts: [], x, z, far }; root.add(s.g); sites.push(s); return s; };
  const mm = new T.Matrix4(), qq = new T.Quaternion(), up = new T.Vector3(0, 1, 0);
  const add = (s, geo, x, z, ry = 0, y = null) => { const g = geo.clone(); g.applyMatrix4(mm.compose(new T.Vector3(x - s.x, (y ?? height(x, z)) - 0.2, z - s.z), qq.setFromAxisAngle(up, ry), new T.Vector3(1, 1, 1))); s.parts.push(g); };
  const done = (s) => { const m = new T.Mesh(T.mergeGeometries(s.parts), M.std); m.position.set(s.x, 0, s.z); m.castShadow = m.receiveShadow = true; s.g.add(m); s.parts = null; };
  const gt = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), im = g.createImageData(256, 256); for (let i = 0; i < 65536; i++) { const v = 205 + 50 * hash2(i, 3) - 60 * Math.abs(Math.sin((i % 256) * 0.2455 * 2) * 0.12) - 30 * hash2((i % 256) >> 4, i >> 12); im.data.set([v, v, v * 0.96, 255], i * 4); } g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(26, 26); t.anisotropy = 4; return t; })();
  const decal = (s, geo, col, x, z, ry, y0, op = 1) => { const p = new T.Mesh(geo, new T.MeshStandardMaterial({ color: col, map: gt, roughness: 1, transparent: op < 1, opacity: op, depthWrite: op === 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); p.rotation.set(-Math.PI / 2, 0, ry); p.position.set(x, height(x, z) + y0, z); p.receiveShadow = true; p.renderOrder = n++; p.material.onBeforeCompile = turf; p.material.customProgramCacheKey = () => 'turf'; s.g.add(p); }; let n = 1;
  for (const a of AIRFIELDS) {
    const r = rng(a.x ^ a.z), raf = a.side === 'raf', s = site(a.x, a.z, 11000);
    decal(s, new T.CircleGeometry(560, 48), 0x6d7f42, a.x, a.z, 0, 0.25); decal(s, new T.PlaneGeometry(90, 1040), 0x8d9a5a, a.x, a.z, 0.5, 0.26, 0.45); decal(s, new T.PlaneGeometry(90, 900), 0x8d9a5a, a.x, a.z, -0.75, 0.27, 0.4); decal(s, new T.RingGeometry(548, 564, 64), 0x77746a, a.x, a.z, 0, 0.28);
    for (let i = 0; i < 3; i++) add(s, MODELS.hangar(), a.x - 610, a.z - 120 + i * 95, Math.PI / 2);
    add(s, MODELS.tower(), a.x - 590, a.z + 190, Math.PI / 2);
    for (let i = 0; i < 9; i++) add(s, MODELS.hut(), a.x - 660 - (i % 3) * 26, a.z + 220 + Math.floor(i / 3) * 34, r() < 0.5 ? 0 : 0.05);
    for (let i = 0; i < 3; i++) add(s, MODELS.fuel(), a.x - 690, a.z - 260 + i * 24, 0);
    for (let i = 0; i < 6; i++) add(s, MODELS.truck(), a.x - 560 + r() * 30, a.z - 180 + r() * 360, r() * TAU);
    s.near = new T.Group(); s.g.add(s.near);
    if (makeAircraft && q.trees > 0.3) for (let i = 0; i < 6; i++) { const an = -0.9 + i * 0.32, x = a.x + Math.sin(an) * 505, z = a.z + Math.cos(an) * 505 * (raf ? 1 : -1); const p = makeAircraft(raf ? (i % 3 ? 'hurricane' : 'spitfire') : 'bf109', { gear: true, lod: 1, seed: i % 2 }); p.spin(0, 0); p.root.position.set(x, height(x, z) + p.gearHeight, z); p.root.rotation.set(0.16, an + (raf ? 0 : Math.PI), 0); s.near.add(p.root); add(s, MODELS.sandbags(), x, z, an); }
    done(s);
  }
  for (const a of RADARS) { const s = site(a.x, a.z, 14000); for (let i = 0; i < 3; i++) add(s, MODELS.radar(), a.x - 70 + i * 62, a.z - 30); for (let i = 0; i < 2; i++) add(s, MODELS.receiver(), a.x - 20 + i * 48, a.z - 130); add(s, MODELS.bunker(), a.x + 20, a.z + 50, 0.2); add(s, MODELS.hut(), a.x - 50, a.z + 60, 1.4); add(s, MODELS.hut(), a.x + 70, a.z + 45, 0.3); done(s); }
  // London
  const L = LONDON, rz = thamesZ, s = site(L.x, L.z, 16000);
  add(s, LANDMARKS.towerbridge(), L.x + 1500, rz(L.x + 1500), Math.PI / 2, 0.5); add(s, LANDMARKS.stpauls(), L.x + 350, rz(L.x + 350) - 330, 1.4); add(s, LANDMARKS.westminster(), L.x - 1250, rz(L.x - 1250) - 145, Math.PI / 2 - 0.2);
  for (const x of [-700, 0, 700]) { const X = L.x + x; add(s, assemble([[B(16, 2, 220), 0x8f8878, 0, 10, 0], ...[-70, -25, 25, 70].map((z) => [B(18, 12, 9), 0x8f8878, 0, 4, z])]), X, rz(X), 0.05, 0.5); }
  for (let i = 0; i < 16; i++) { const x = L.x + 2100 + i * 260, k = i % 2 ? 1 : -1, z = rz(x) + k * (thamesW(x) + 60); add(s, MODELS.crane(), x, z - k * 34, k > 0 ? 0 : Math.PI); add(s, i % 3 ? MODELS.hangar() : MODELS.factory(), x + 90, z + k * 50, k > 0 ? 0 : Math.PI); }
  done(s);
  const blocks = [0, 1, 2].map((i) => LANDMARKS.block(40 + i)), chunk = new Map(), r = rng(77);
  for (let i = -17; i <= 17; i++) for (let j = -14; j <= 14; j++) {
    const x = L.x + i * 190 + (r() - 0.5) * 20, z = L.z + j * 175 + (r() - 0.5) * 20, d = Math.hypot(i / 17, j / 14); if (d > 1 || r() < d * 0.35) continue;
    if (Math.abs(z - rz(x)) < thamesW(x) + 120 || [[1500, 0], [350, -330], [-1250, -145]].some(([a, b]) => Math.hypot(x - L.x - a, z - rz(L.x + a) - b) < 190)) continue;
    const t = r.int(0, 2), key = `${t},${Math.floor(i / 9)},${Math.floor(j / 8)}`; if (!chunk.has(key)) chunk.set(key, { t, l: [] });
    chunk.get(key).l.push(new T.Matrix4().compose(new T.Vector3(x, height(x, z) - 0.5, z), new T.Quaternion().setFromAxisAngle(up, r.int(0, 3) * Math.PI / 2 + 0.05), new T.Vector3(1, clamp(1.25 - d * 0.7, 0.5, 1.3), 1)));
  }
  for (const c of chunk.values()) { const m = new T.InstancedMesh(blocks[c.t], M.city, c.l.length); c.l.forEach((x, i) => m.setMatrixAt(i, x)); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); s.g.add(m); }
  return { root, update(cam) { for (const s of sites) { const d = Math.hypot(cam.x - s.x, cam.z - s.z); s.g.visible = d < s.far; if (s.near) s.near.visible = d < 2600 * Math.max(0.6, q.view); } } };
}
