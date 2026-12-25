// The map: a compressed south-east England, the Channel and the French
// coast. x = east, y = up, z = south, in metres. Shared by the simulation
// (ground height) and the graphics (terrain mesh, scenery).
import { clamp, fbm2, lerp, noise2, rng, smooth } from '../util.js';

export const SIZE = 65536; // the map is a square of this size around the origin
export const coastE = (x) => 700 * Math.sin(x / 5200 + 0.6) + 420 * Math.sin(x / 1900) + (fbm2(x / 1400 + 40, 7.3, 3) - 0.5) * 900;
export const coastF = (x) => 15200 + 900 * Math.sin(x / 6100 + 2) + (fbm2(x / 1500 + 9, 31.7, 3) - 0.5) * 1100;
export const thamesZ = (x) => -15200 + 420 * Math.sin(x / 1500) + 260 * Math.sin(x / 640 + 1);
export const thamesW = (x) => x < -5200 ? 95 : lerp(95, 2300, Math.pow(clamp((x + 5200) / 21000, 0, 1), 1.6));

export const LONDON = { x: -11000, z: -14900, r: 5200 };
export const TOWNS = [
  { id: 'dover', x: 900, z: -620, r: 720 }, { id: 'folkestone', x: -5200, z: -900, r: 760 }, { id: 'canterbury', x: -1500, z: -7600, r: 900 },
  { id: 'ashford', x: -7200, z: -6000, r: 620 }, { id: 'margate', x: 7600, z: -5200, r: 700 }, { id: 'maidstone', x: -9800, z: -9000, r: 800 },
  { id: 'calais', x: 2600, z: 17600, r: 1000 }, { id: 'boulogne', x: -7400, z: 17800, r: 900 }, { id: 'hastings', x: -14500, z: -1200, r: 800 },
];
export const AIRFIELDS = [
  { id: 'hawkinge', side: 'raf', x: -4200, z: -2900 }, { id: 'manston', side: 'raf', x: 6200, z: -4600 }, { id: 'biggin', side: 'raf', x: -9200, z: -11200 },
  { id: 'kenley', side: 'raf', x: -13800, z: -10400 }, { id: 'hornchurch', side: 'raf', x: -4200, z: -18200 },
  { id: 'wissant', side: 'lw', x: -2400, z: 18200 }, { id: 'guines', side: 'lw', x: 5200, z: 20800 }, { id: 'audembert', side: 'lw', x: -5200, z: 21600 },
];
export const RADARS = [{ id: 'dover', x: 2600, z: -900 }, { id: 'rye', x: -9400, z: -900 }, { id: 'foreness', x: 8600, z: -3300 }];

const flat = [...AIRFIELDS.map((a) => ({ ...a, r: 760 })), ...RADARS.map((a) => ({ ...a, r: 240 }))];

/** Signed "landness": metres from the nearest shore (land > 0). */
export function shore(x, z) {
  const e = coastE(x) - z, f = z - coastF(x);
  let d = Math.max(e, f);
  if (e > 0) { // the Thames cuts into England, the east coast ends it
    const t = Math.abs(z - thamesZ(x)) - thamesW(x);
    d = Math.min(d, t * 0.9, 12500 + 500 * Math.sin(z / 900) - x);
  }
  return d;
}
const raw = (x, z, d) => {
  const river = z < -9000 ? smooth(0, 900, Math.abs(z - thamesZ(x)) - thamesW(x)) : 1;
  const cliff = 58 + 52 * smooth(0.35, 0.65, noise2(x / 2600 + 5, z > 8000 ? 9 : 2)) ;
  const down = 26 + 95 * Math.pow(fbm2(x / 3400 + 11, z / 3400 + 3, 4), 1.4) + 14 * (fbm2(x / 620, z / 620, 3) - 0.5);
  return Math.max(3, lerp(lerp(3, down * 0.4, smooth(0, 700, d)), cliff + down * 0.75 * smooth(60, 1300, d), river) * smooth(0, 1, 1));
};
const flatH = new Map();
/** Ground height; the sea floor is negative, so max(0, h) is the surface. */
export function height(x, z) {
  const d = shore(x, z);
  if (d < -260) return -30;
  if (d < 0) return -1 + d * 0.11;
  const beach = smooth(22, 54, d);
  let h = lerp(Math.min(4, d * 0.16), raw(x, z, d), beach);
  for (const a of flat) {
    const q = Math.hypot(x - a.x, z - a.z);
    if (q < a.r * 1.7) { if (!flatH.has(a)) flatH.set(a, raw(a.x, a.z, shore(a.x, a.z))); h = lerp(flatH.get(a), h, smooth(a.r, a.r * 1.7, q) * 1); if (d < 62) h = Math.min(h, lerp(4, h, beach)); }
  }
  return h;
}
export const surface = (x, z) => Math.max(0, height(x, z));

/** 0..1 how built-up a place is. */
export function town(x, z) {
  let t = smooth(LONDON.r, LONDON.r * 0.55, Math.hypot(x - LONDON.x, (z - LONDON.z) * 1.25) + (noise2(x / 700, z / 700) - 0.5) * 1500);
  for (const q of TOWNS) { const d = Math.hypot(x - q.x, z - q.z); if (d < q.r * 1.5) t = Math.max(t, smooth(q.r * 1.15, q.r * 0.5, d + (noise2(x / 190, z / 190) - 0.5) * q.r * 0.8)); }
  return t;
}
/** 0..1 woodland. */
export function wood(x, z) {
  const w = smooth(0.6, 0.665, fbm2(x / 1250 + 70, z / 1250 + 20, 4));
  if (w === 0) return 0;
  for (const a of flat) if (Math.hypot(x - a.x, z - a.z) < a.r * 1.25) return 0;
  return w * (1 - town(x, z)) * smooth(90, 240, shore(x, z));
}
export { rng };
