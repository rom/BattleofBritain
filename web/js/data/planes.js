// Aircraft performance (arcade values), upgrades and difficulty levels.
// Speeds in m/s, sizes in real metres, damage in hit points.
export const PLANES = {
  spitfire: { side: 'raf', role: 'fighter', speed: 112, turn: 1.18, roll: 3.6, hp: 100, guns: { n: 8, dmg: 3.1, rate: 0.055, spread: 0.0055 }, size: [5.6, 1.5, 4.6], crew: 1, stats: [9, 9, 6, 6, 0] },
  hurricane: { side: 'raf', role: 'fighter', speed: 104, turn: 1.12, roll: 3.1, hp: 130, guns: { n: 8, dmg: 3.4, rate: 0.055, spread: 0.0042 }, size: [6.1, 1.6, 4.8], crew: 1, stats: [7, 8, 8, 7, 0] },
  bf109: { side: 'lw', role: 'fighter', speed: 114, turn: 1.08, roll: 3.4, hp: 95, guns: { n: 4, dmg: 5.6, rate: 0.085, spread: 0.0055, cannon: true }, size: [4.9, 1.4, 4.3], crew: 1, stats: [9, 8, 5, 8, 0] },
  bf110: { side: 'lw', role: 'heavy', speed: 106, turn: 0.86, roll: 2.4, hp: 170, guns: { n: 6, dmg: 5.4, rate: 0.07, spread: 0.005, cannon: true }, size: [8, 1.8, 6], crew: 2, bombs: 4, turrets: [{ at: [0, 1.7, 1.4], dir: 1, arc: 1.2 }], stats: [8, 5, 8, 9, 4] },
  ju87: { side: 'lw', role: 'bomber', speed: 80, turn: 0.8, roll: 2.1, hp: 130, guns: { n: 2, dmg: 4, rate: 0.09, spread: 0.007 }, size: [6.9, 1.8, 5.5], crew: 2, bombs: 5, turrets: [{ at: [0, 1.6, 1.2], dir: 1, arc: 1.1 }], stats: [4, 5, 6, 3, 7] },
  ju88: { side: 'lw', role: 'bomber', speed: 88, turn: 0.55, roll: 1.4, hp: 300, guns: { n: 2, dmg: 4, rate: 0.09, spread: 0.007 }, size: [9.2, 2, 7.2], crew: 4, bombs: 8, turrets: [{ at: [0, 1.8, -2.4], dir: 1, arc: 1.3 }, { at: [0, -1.4, -2.4], dir: 1, arc: 1.1 }], stats: [6, 4, 9, 4, 8] },
  do17: { side: 'lw', role: 'bomber', speed: 84, turn: 0.55, roll: 1.4, hp: 270, guns: { n: 2, dmg: 4, rate: 0.09, spread: 0.007 }, size: [9, 2, 8], crew: 4, bombs: 8, turrets: [{ at: [0, 1.5, -3.6], dir: 1, arc: 1.3 }, { at: [0, -1.2, -3.4], dir: 1, arc: 1.1 }], stats: [6, 4, 7, 4, 7] },
  he111: { side: 'lw', role: 'bomber', speed: 78, turn: 0.45, roll: 1.1, hp: 360, guns: { n: 2, dmg: 4, rate: 0.09, spread: 0.007 }, size: [11, 2.2, 8.4], crew: 5, bombs: 10, turrets: [{ at: [0, 1.9, 0.6], dir: 1, arc: 1.4 }, { at: [0, -1.8, 1.6], dir: 1, arc: 1.2 }, { at: [0, 0, -7.4], dir: 0, arc: 0.9 }], stats: [4, 3, 10, 4, 10] },
};
/** Aircraft are drawn and hit-tested this much larger than life in flight. */
export const SCALE = 2.2;

export const DIFFICULTIES = {
  supereasy: { hp: 0.5, dmg: 0.25, aim: 0.35, assist: 0.085, lives: 6, regen: 5, score: 0.5, count: 0.6, fire: 0.5, turn: 0.6 },
  easy: { hp: 0.75, dmg: 0.5, aim: 0.55, assist: 0.06, lives: 4, regen: 3, score: 0.75, count: 0.8, fire: 0.7, turn: 0.75 },
  normal: { hp: 1, dmg: 0.85, aim: 0.75, assist: 0.042, lives: 3, regen: 1.6, score: 1, count: 1, fire: 1, turn: 0.88 },
  hard: { hp: 1.2, dmg: 1.15, aim: 0.95, assist: 0.026, lives: 2, regen: 0.8, score: 1.5, count: 1.15, fire: 1.2, turn: 0.98 },
  superhard: { hp: 1.45, dmg: 1.45, aim: 1.15, assist: 0.014, lives: 1, regen: 0, score: 2, count: 1.3, fire: 1.4, turn: 1.05 },
  insane: { hp: 1.8, dmg: 1.9, aim: 1.4, assist: 0, lives: 0, regen: 0, score: 3, count: 1.5, fire: 1.7, turn: 1.12 },
};
export const DIFF_IDS = Object.keys(DIFFICULTIES);

/** Upgrades: four steps each, bought with merit earned in missions. */
export const UPGRADES = {
  engine: { cost: [300, 700, 1300, 2200] }, armour: { cost: [300, 700, 1300, 2200] }, guns: { cost: [400, 900, 1600, 2600] }, cooling: { cost: [200, 500, 900, 1500] },
  special: { cost: [350, 800, 1400, 2300] }, wingmen: { cost: [350, 800, 1400, 2300] },
};
/** Performance of an aircraft with upgrades fitted. */
export function fitted(id, up = {}) {
  const p = PLANES[id], l = (k) => Math.max(0, Math.min(4, up[k] | 0));
  return { speed: p.speed * (1 + 0.035 * l('engine')), turn: p.turn * (1 + 0.04 * l('engine')), hp: p.hp * (1 + 0.16 * l('armour')), dmg: p.guns.dmg * (1 + 0.13 * l('guns')), heat: 1 / (1 + 0.28 * l('cooling')), special: 2 + l('special'), bombs: (p.bombs || 0) + 2 * l('special'), wing: 1 + 0.2 * l('wingmen') };
}
export const FORMATIONS = {
  vic: (i) => { const s = i % 2 ? 1 : -1, r = Math.ceil(i / 2); return [s * r * 34, -r * 4, -r * 30]; },
  finger: (i) => [[0, 0, 0], [-34, 0, -26], [36, 4, -34], [70, 8, -64]][i % 4].map((v, k) => v + (i >= 4 ? [0, 20, -130][k] * Math.floor(i / 4) : 0)),
  astern: (i) => [0, -i * 5, -i * 46],
  abreast: (i) => [(i % 2 ? 1 : -1) * Math.ceil(i / 2) * 48, 0, -2],
  box: (i) => { const row = Math.floor(i / 3), k = i % 3; return [(k === 0 ? 0 : k === 1 ? -1 : 1) * 46, row * 14 - (k ? 6 : 0), -row * 74 - (k ? 38 : 0)]; },
};
