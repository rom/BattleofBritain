// Small signed-distance-field toolkit used to sculpt the characters.
// Points are plain numbers, distances are in decimetres (1 = 10 cm).
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const sphere = (x, y, z, cx, cy, cz, r) => len(x - cx, y - cy, z - cz) - r;
export function ellipsoid(x, y, z, cx, cy, cz, rx, ry, rz) {
  x -= cx; y -= cy; z -= cz;
  const k0 = len(x / rx, y / ry, z / rz), k1 = len(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
}
/** Capsule from a to b with radius ra at a and rb at b. */
export function capsule(x, y, z, ax, ay, az, bx, by, bz, ra, rb = ra) {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return len(px - dx * h, py - dy * h, pz - dz * h) - mix(ra, rb, h);
}
export function box(x, y, z, cx, cy, cz, hx, hy, hz, r = 0) {
  const qx = Math.abs(x - cx) - hx + r, qy = Math.abs(y - cy) - hy + r, qz = Math.abs(z - cz) - hz + r;
  return len(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
/** Elliptic torus lying in the xy plane of its centre. */
export function ring(x, y, z, cx, cy, cz, rx, ry, r) {
  x -= cx; y -= cy; z -= cz;
  const k = len(x / rx, y / ry, 0), d2 = (k - 1) * Math.min(rx, ry);
  return Math.sqrt(d2 * d2 + z * z) - r;
}
const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const c = (a, b, d) => hash(xi + a, yi + b, zi + d);
  return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), fx), mix(c(0, 1, 0), c(1, 1, 0), fx), fy),
    mix(mix(c(0, 0, 1), c(1, 0, 1), fx), mix(c(0, 1, 1), c(1, 1, 1), fx), fy), fz) * 2 - 1;
}
export const fbm = (x, y, z) => noise(x, y, z) * 0.6 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.15;

/** Grid lines from lo to hi: spacing fine inside the band, h outside. */
function lines(lo, hi, h, band) {
  const out = [lo]; while (out[out.length - 1] < hi) { const x = out[out.length - 1], k = band ? ss(0.25, 0, Math.max(band[0] - x, x - band[1])) : 0; out.push(x + (band ? mix(h, band[2], k) : h)); } return out;
}
/** Naive surface nets over the box lo..hi. f(x,y,z) returns the distance.
 *  bands: per axis [from, to, spacing] where the grid is finer (the face). */
export function surfaceNets(f, lo, hi, h, bands = []) {
  const X = lines(lo[0], hi[0], h, bands[0]), Y = lines(lo[1], hi[1], h, bands[1]), Z = lines(lo[2], hi[2], h, bands[2]), nx = X.length, ny = Y.length, nz = Z.length;
  const v = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx;) {
      const d = f(X[i], Y[j], Z[k]);
      v[id(i, j, k)] = d;
      // far from the surface: skip ahead (the field is close to 1-Lipschitz)
      let skip = Math.floor(Math.abs(d) * 0.45 / h) - 1;
      for (i++; skip > 0 && i < nx; i++, skip--) v[id(i, j, k)] = d;
    }
  }
  const at = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0, neg = 0;
    const g = [];
    for (let b = 0; b < 8; b++) { const q = v[id(i + (b & 1), j + (b >> 1 & 1), k + (b >> 2))]; g.push(q); if (q < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    for (let a = 0; a < 8; a++) for (let ax = 0; ax < 3; ax++) {
      const b = a | 1 << ax;
      if (b === a || g[a] < 0 === g[b] < 0) continue;
      const t = g[a] / (g[a] - g[b]);
      sx += (a & 1) + (ax === 0 ? t : 0); sy += (a >> 1 & 1) + (ax === 1 ? t : 0); sz += (a >> 2) + (ax === 2 ? t : 0); c++;
    }
    at[id(i, j, k)] = pos.length / 3;
    pos.push(mix(X[i], X[i + 1], sx / c), mix(Y[j], Y[j + 1], sy / c), mix(Z[k], Z[k + 1], sz / c));
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[id(i, j, k)] < 0;
    if (s !== v[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], !s);
    if (s !== v[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], !s);
    if (s !== v[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], !s);
  }
  return { pos, idx };
}
