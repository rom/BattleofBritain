// The simulation: aircraft, bullets, bombs, flak, ground targets, waves and
// goals. No graphics and no DOM, so it runs in tests, in demos and on the
// host of an online game alike. Fixed 60 Hz steps.
import { clamp, damp, lerp, rng, wrap } from '../util.js';
import { DIFFICULTIES, FORMATIONS, PLANES, SCALE, fitted } from '../data/planes.js';
import { height, surface, thamesW, thamesZ } from './world.js';
import { flyAI, railAI, bossAI } from './ai.js';

export const DT = 1 / 60;
export const FALL = 3.4; // seconds a level bomb falls in the bomb-aimer scenes
const G = 9.8;
export const fwd = (p, o = {}) => { const c = Math.cos(p.pitch); o.x = Math.sin(p.yaw) * c; o.y = Math.sin(p.pitch); o.z = -Math.cos(p.yaw) * c; return o; };
/** Aircraft axes in the world: right, up, forward. */
export function axes(p) {
  const f = fwd(p), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), sp = Math.sin(p.pitch), cr = Math.cos(p.roll), sr = Math.sin(p.roll);
  const r0 = { x: cy, y: 0, z: sy }, u0 = { x: -sy * sp, y: Math.cos(p.pitch), z: cy * sp }; // level axes; positive roll drops the right wing
  return { f, r: { x: r0.x * cr - u0.x * sr, y: r0.y * cr - u0.y * sr, z: r0.z * cr - u0.z * sr }, u: { x: u0.x * cr + r0.x * sr, y: u0.y * cr + r0.y * sr, z: u0.z * cr + r0.z * sr } };
}
export const RAIL = { scroll: { u: 104, lo: -58, hi: 52 }, iso: { u: 74, lo: -30, hi: 40 } };
const GROUND = { // hit points, radius, height, score
  freighter: [260, 26, 12, 700], destroyer: [420, 26, 14, 1000], eboat: [90, 13, 6, 350], cruiser: [2600, 40, 20, 6000], radar: [220, 20, 90, 800], receiver: [160, 14, 60, 600], hangar: [260, 28, 15, 600], fuel: [70, 10, 9, 400], hut: [60, 11, 5, 150], truck: [36, 7, 4, 150], flak: [70, 8, 5, 350], tower: [150, 11, 10, 450],
  factory: [360, 34, 20, 800], crane: [120, 11, 24, 350], loco: [140, 9, 5, 700], wagon: [70, 7, 5, 200], railgun: [3200, 26, 14, 7000], balloon: [14, 9, 9, 200], parked: [50, 10, 4, 350], bunker: [300, 14, 6, 600], stpauls: [9e9, 60, 90, 0],
};

export class Sim {
  /**
   * @param {{mission: object, difficulty?: string, seed?: number, players: {plane: string, upgrades?: object, name?: string}[], endless?: boolean, wing?: number}} o
   */
  constructor(o) {
    const m = this.m = o.mission; this.kind = m.kind; this.diff = DIFFICULTIES[o.difficulty] || DIFFICULTIES.normal; this.r = rng(o.seed ?? 1); this.endless = !!o.endless; this.kill = [0, 0];
    this.t = 0; this.id = 1; this.planes = []; this.bullets = []; this.bombs = []; this.ground = []; this.chutes = []; this.pickups = []; this.events = []; this.shake = 0;
    this.side = m.side; this.foe = m.side === 'raf' ? 'lw' : 'raf'; this.state = 'play'; this.score = 0; this.stats = { kills: 0, bombers: 0, ground: 0, shots: 0, hits: 0, lost: 0, bosses: 0, combo: 0, saved: 0 }; this.combo = 0; this.comboT = 0;
    this.form = m.form || 'finger'; this.order = 'cover'; this.waveI = 0; this.loop = 0; this.waveT = 0; this.escaped = 0; this.endT = 0; this.bombed = 0;
    const [px, pz] = m.place, yaw = this.yaw = (m.yaw || 0) / 57.2958; this.alt = m.alt || 420;
    this.rail = { x: px, z: pz, yaw, speed: m.speed || 74, s: 0 };
    this.railed = this.kind !== 'free';
    this.players = o.players.map((q, i) => this.addPlayer(q, i));
    for (const g of m.ground || []) this.addGround(g);
    for (const a of m.allies || []) this.spawn(a, true);
    if (!this.railed) { const wm = o.wing ?? m.wing ?? 2; for (let i = 0; i < wm; i++) { const w = this.add(m.wingPlane || (PLANES[this.players[0].type].role === 'bomber' ? 'bf109' : this.players[0].type), this.side, { wing: i + this.players.length, name: 'wing' + i }); w.mode = 'wing'; w.hp = w.max *= 1.6; w.skill = 0.75 * fitted('spitfire', o.players[0].upgrades).wing; const f = this.slot(this.players[0], w.wing); Object.assign(w, f); } }
    this.emit('start');
  }
  emit(type, d = {}) { this.events.push({ type, ...d }); }
  /** Rail coordinates (right, forward) to the world. */
  world(u, v, o = {}) { const { x, z, yaw } = this.rail, s = Math.sin(yaw), c = Math.cos(yaw); o.x = x + c * u + s * v; o.z = z + s * u - c * v; return o; }
  local(x, z) { const d = x - this.rail.x, e = z - this.rail.z, s = Math.sin(this.rail.yaw), c = Math.cos(this.rail.yaw); return { u: d * c + e * s, v: d * s - e * c }; }

  add(type, side, d = {}) {
    const q = PLANES[type], p = { id: this.id++, type, side, x: 0, y: this.alt, z: 0, vx: 0, vy: 0, vz: 0, yaw: this.yaw, pitch: 0, roll: 0, speed: q.speed, max: q.hp, hp: q.hp, heat: 0, cool: 0, gun: 0, inv: 0, t: 0, skill: 1, turn: q.turn, dmg: q.guns.dmg, u: 0, v: 0, trick: 0, tw: (q.turrets || []).map(() => 0), ...d };
    this.planes.push(p); return p;
  }
  addPlayer(q, i) {
    const f = fitted(q.plane, q.upgrades), p = this.add(q.plane, this.side, { player: i, name: q.name || '', max: f.hp, hp: f.hp, dmg: f.dmg, turn: f.turn, top: f.speed, heatK: f.heat, bombs: this.kind === 'bomb' ? 14 + f.bombs : f.bombs || 0, special: f.special, lives: this.diff.lives, power: 1, inv: 2, ax: 0, ay: 0, tilt: 0 });
    p.maxBombs = p.bombs; this.place(p, i); return p;
  }
  place(p, i) {
    p.yaw = this.yaw; p.pitch = 0; p.roll = 0; p.speed = PLANES[p.type].speed; p.y = this.alt; p.heat = 0;
    if (this.railed) { p.u = (i - (this.players?.length > 1 || i ? 0.5 : 0)) * 44; p.v = this.kind === 'iso' ? -18 : -34; if (this.kind === 'gunner' || this.kind === 'bomb') { p.u = this.kind === 'bomb' ? i * 64 : 0; p.v = 0; } Object.assign(p, this.world(p.u, p.v)); if (this.kind === 'iso') p.y = surface(p.x, p.z) + 80; } else { const s = Math.cos(this.yaw), c = Math.sin(this.yaw); p.x = this.m.place[0] + s * i * 46; p.z = this.m.place[1] + c * i * 46; p.y = Math.max(this.alt, surface(p.x, p.z) + 200); }
  }
  /** Position of a formation slot behind a leader. */
  slot(l, i, form = this.form) { const [r, u, f] = FORMATIONS[form](i), s = Math.sin(l.yaw), c = Math.cos(l.yaw); return { x: l.x + c * r + s * f, y: Math.max(l.y + u, 60), z: l.z + s * r - c * f, yaw: l.yaw }; }

  addGround(g) {
    const n = g.n || 1; for (let i = 0; i < n; i++) {
      const [hp, r, h, score] = GROUND[g.kind]; let x, z; if (g.s !== undefined && this.m.river) { const u = (g.u || 0) + (g.du || 0) * i, ship = ['freighter', 'destroyer', 'eboat', 'cruiser'].includes(g.kind); x = this.m.place[0] - g.s - (g.ds || 0) * i; const c = Math.sign(g.u || 1); z = thamesZ(x) + (ship ? clamp(u, -thamesW(x) * 0.5, thamesW(x) * 0.5) : c * (thamesW(x) + Math.abs(u))); } else if (g.s !== undefined) { const o = this.world((g.u || 0) + (g.du || 0) * i, g.s + (g.ds || 0) * i); x = o.x; z = o.z; } else { x = g.at[0] + (g.du || 0) * i; z = g.at[1] + (g.ds || 0) * i; }
      const y = g.kind === 'balloon' ? surface(x, z) + (g.y || 260) : surface(x, z), foe = g.side !== this.side;
      const e = { id: this.id++, ground: true, kind: g.kind, side: g.side, x, y, z, yaw: ((g.yaw || 0)) / 57.2958 + (g.s !== undefined ? this.rail.yaw : 0), hp: hp * (foe ? (g.boss ? this.diff.hp : 1) : g.tough || 1), max: 0, r: r * (g.scale || 1), h, score, protect: !!g.protect, target: !!g.target, boss: g.boss, sp: g.speed || 0, aa: g.aa ?? (['flak', 'destroyer', 'cruiser', 'railgun', 'eboat'].includes(g.kind) ? 1 : 0), cool: this.r() * 3, t: 0, scale: g.scale || 1, name: g.name }; e.max = e.hp; this.ground.push(e); if (g.boss) { this.boss = e; this.emit('boss', { name: g.boss }); }
    }
  }
  /** Spawns a flight. from: [bearing in degrees, distance] seen from the mission centre. */
  spawn(w, ally = false) {
    const side = ally ? this.side : this.foe, n = Math.max(1, ally || w.boss || w.fixed ? w.n || 1 : Math.round((w.n || 1) * this.diff.count)), q = PLANES[w.type], list = [];
    if (this.railed) return this.spawnRail(w, side, n);
    const b = (w.from?.[0] ?? 0) / 57.2958, d = w.from?.[1] ?? 3000, C = w.near && this.players[0] ? this.players[0] : { x: this.m.place[0], z: this.m.place[1] };
    const x = C.x + Math.sin(b) * d, z = C.z - Math.cos(b) * d, y = Math.max(w.alt || this.alt, surface(x, z) + 150); let yaw = b + Math.PI, tgt = null;
    if (w.to) { tgt = this.targetOf(w.to); yaw = Math.atan2(tgt.x - x, -(tgt.z - z)); }
    let lead = null;
    for (let i = 0; i < n; i++) {
      const k = ally ? 1.5 : w.boss ? this.diff.hp * (w.tough || 6) : this.diff.hp, p = this.add(w.type, side, { yaw, max: q.hp * k, hp: q.hp * k, skill: (w.skill || 1) * (ally ? 0.8 : this.diff.aim), boss: w.boss, name: w.boss || '', turn: q.turn * (ally ? 0.9 : this.diff.turn) * (w.boss ? 1.12 : 1), role: w.role || (q.role === 'bomber' ? 'bomb' : 'fight'), tgt, lead: lead?.id, slotI: i, form: w.form || (q.role === 'bomber' ? 'box' : 'finger'), cool: 1 + this.r() * 2, bombs: q.bombs || 0, protect: !!w.protect });
      if (!lead) { lead = p; p.x = x; p.y = y; p.z = z; } else Object.assign(p, this.slot(lead, i, p.form)); p.mode = p.role; list.push(p); if (w.boss) { this.boss = p; p.phase = 1; this.emit('boss', { name: w.boss }); }
    }
    return list;
  }
  spawnRail(w, side, n) {
    const q = PLANES[w.type], list = [];
    for (let i = 0; i < n; i++) {
      const k = side === this.side ? 1.5 : w.boss ? this.diff.hp * (w.tough || 9) : this.diff.hp * (this.kind === 'gunner' ? 0.8 : q.role === 'bomber' ? 0.55 : 0.34);
      const p = this.add(w.type, side, { max: q.hp * k, hp: q.hp * k, skill: this.diff.aim, boss: w.boss, name: w.boss || '', path: w.path || 'dive', i, n, wait: i * (w.gap ?? 0.45), u0: w.u ?? 0, du: w.du ?? 26, flip: w.flip ? -1 : 1, cool: 0.8 + this.r() * 1.6, big: w.big || 1, drop: w.drop && i === n - 1 ? w.drop : null, fire: w.fire ?? 1, v: 400, seed: this.r(), protect: !!w.protect, base: this.railAlt() });
      if (side === this.side) { p.path = 'ally'; const f = FORMATIONS.box(i + 1); p.u0 = f[0] * 1.15; p.v0 = f[2] * 0.8 + (w.v || 0); p.dy = f[1]; p.wait = 0; p.v = p.v0; p.u = p.u0; }
      railAI(this, p, 0); if (w.boss) { this.boss = p; p.phase = 1; this.emit('boss', { name: w.boss }); } list.push(p);
    }
    return list;
  }
  railAlt() { return this.kind === 'iso' ? surface(this.rail.x, this.rail.z) + 80 : this.alt; }
  targetOf(to) { if (Array.isArray(to)) return { x: to[0], z: to[1] }; const g = this.ground.filter((e) => e.kind === to && e.hp > 0); if (g.length) return g[Math.floor(this.r() * g.length)]; const any = this.ground.find((e) => e.hp > 0); return any || { x: this.m.place[0], z: this.m.place[1] }; }
  foes(side) { return this.planes.filter((p) => p.side !== side && p.hp > 0); }

  // --- weapons ---------------------------------------------------------------------------
  shoot(p, dx, dy, dz, o = {}) {
    const sp = o.speed || 640, s = o.spread ?? 0.006, r = this.r; dx += (r() - 0.5) * 2 * s; dy += (r() - 0.5) * 2 * s; dz += (r() - 0.5) * 2 * s; const l = 1 / Math.hypot(dx, dy, dz);
    const b = { x: o.x ?? p.x, y: o.y ?? p.y, z: o.z ?? p.z, vx: dx * l * sp + (o.ix ?? p.vx), vy: dy * l * sp + (o.iy ?? p.vy), vz: dz * l * sp + (o.iz ?? p.vz), life: o.life || 1.35, dmg: o.dmg || 3, own: p.id, side: p.side === 'raf' ? 0 : 1, team: p.side, big: o.big, orb: o.orb, player: p.player, age: 0 };
    this.bullets.push(b); if (p.player !== undefined) this.stats.shots++; return b;
  }
  fireGuns(p) {
    const g = PLANES[p.type].guns, a = axes(p), W = PLANES[p.type].size, pl = p.player !== undefined; p.gun++; const side = p.gun % 2 ? 1 : -1, rail = this.railed;
    const off = (g.cannon ? 0.35 : 0.5) * W[0] * SCALE * (p.gun % 4 < 2 ? 0.75 : 0.55), nose = W[2] * SCALE * 0.45, conv = rail ? 900 : 420;
    let d = { x: a.f.x, y: a.f.y, z: a.f.z };
    if (rail) d = { x: Math.sin(this.rail.yaw), y: 0, z: -Math.cos(this.rail.yaw) };
    const tgt = pl ? this.assist(p, d) : null; if (tgt) d = tgt;
    const n = rail ? Math.min(3, p.power || 1) : 1;
    for (let k = 0; k < n; k++) for (const s of rail ? [-1, 1] : [side]) {
      const o = s * off * (rail ? 0.62 + k * 0.42 : 1), x = p.x + a.r.x * o + a.f.x * nose, y = p.y + (rail ? 0 : a.r.y * o + a.f.y * nose) - 0.4, z = p.z + a.r.z * o + a.f.z * nose;
      const fan = rail ? k * 0.07 * s : 0, R = { x: Math.cos(this.rail.yaw), z: Math.sin(this.rail.yaw) }; const q = -o / conv;
      this.shoot(p, d.x + a.r.x * q + R.x * fan, d.y + a.r.y * q, d.z + a.r.z * q + R.z * fan, { x, y, z, dmg: p.dmg * (rail ? 1.25 : 2), spread: rail ? 0.004 : g.spread, big: g.cannon && p.gun % 2, speed: rail ? 400 : 640, life: rail ? 0.62 : 1.35 });
    }
    this.emit('gun', { id: p.id, cannon: !!g.cannon, player: p.player });
  }
  /** Direction towards the lead point of a target close to the line of fire. */
  assist(p, d) {
    let best = null, score = 1; const cone = this.railed ? 0.05 + this.diff.assist * 0.5 : this.diff.assist, iso = this.kind === 'iso';
    const test = (e, evx, evy, evz) => { const dx = e.x - p.x, dy = e.y - p.y, dz = e.z - p.z, l = Math.hypot(dx, dy, dz); if (l > 760 || l < 20) return; const t = l / (this.railed ? 400 : 640), X = dx + (evx - p.vx) * t, Y = dy + (evy - p.vy) * t, Z = dz + (evz - p.vz) * t, m = Math.hypot(X, Y, Z), dot = (X * d.x + Y * d.y + Z * d.z) / m, an = Math.acos(clamp(dot, -1, 1)); let lim = cone; if (iso) { const h = Math.hypot(X, Z), c = (X * d.x + Z * d.z) / h; if (Math.acos(clamp(c, -1, 1)) > 0.12 || l > 300 || Math.abs(Y) > h * 0.8) return; lim = 0.9; } if (an > lim) return; const s = an / lim * (iso ? 0.5 + l / 600 : 1); if (s < score) { score = s; best = { x: X / m, y: Y / m, z: Z / m, e }; } };
    if (this.kind === 'scroll') return null;
    for (const e of this.planes) if (e.side !== p.side && e.hp > 0) test(e, e.vx, e.vy, e.vz);
    if (iso || this.kind === 'free') for (const g of this.ground) if (g.side !== p.side && g.hp > 0 && g.max < 1e8) test({ x: g.x, y: g.y + Math.min(g.h * 0.4, 12), z: g.z }, 0, 0, 0);
    return best;
  }
  dropBomb(p) {
    const lvl = this.kind === 'bomb'; const b = { x: p.x, y: p.y - 3, z: p.z, vx: p.vx, vy: lvl ? 0 : Math.min(p.vy, 0) - 6, vz: p.vz, own: p.id, team: p.side, player: p.player, t: 0, g: lvl ? 2 * (p.y - surface(p.x, p.z)) / (FALL * FALL) : this.kind === 'scroll' ? 90 : 22, dmg: this.kind === 'free' ? 210 : 170, r: this.kind === 'bomb' ? 34 : 30 };
    if (this.kind === 'scroll') { b.y = p.y; b.g = 2 * (p.y - surface(p.x, p.z)) / 0.81; b.vy = 0; }
    this.bombs.push(b); this.emit('drop', { player: p.player, id: p.id }); return b;
  }
  /** The special attack: the squadron sweeps the sky (or bombs for bombers). */
  special(p) {
    if (p.special <= 0) return; p.special--; this.emit('special', { player: p.player });
    for (const e of this.foes(p.side)) { const d = Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z); if (d < (this.railed ? 260 : 1500)) this.hit(e, e.boss ? e.max * 0.07 : this.railed ? 90 : 55, p.id, p.player); }
    if (this.railed) this.bullets = this.bullets.filter((b) => b.team === p.side);
  }

  hit(e, dmg, own, player) {
    if (e.hp <= 0 || e.inv > 0) return; const pl = e.player !== undefined;
    if (pl) { if (this.god) dmg = 0; dmg *= this.railed ? 1 : 0.9; e.hurt = 0.35; this.shake = Math.max(this.shake, 0.25); this.emit('hurt', { player: e.player, from: own }); e.calm = 0; }
    e.hp -= dmg; e.last = own; e.hitT = 0.12; if (player !== undefined) { this.stats.hits++; e.byPlayer = player; }
    if (e.hp <= 0) this.down(e, player ?? (e.byPlayer !== undefined && e.hitT > 0 ? e.byPlayer : undefined));
  }
  addScore(n, x, y, z, player) { const k = 1 + Math.min(this.combo, 10) * 0.1, v = Math.round(n * k * this.diff.score / 5) * 5; this.score += v; if (x !== undefined) this.emit('score', { x, y, z, v, player }); }
  down(e, player) {
    e.hp = 0;
    if (e.ground) { this.emit('ground', { x: e.x, y: e.y, z: e.z, kind: e.kind, id: e.id, r: e.r, boss: e.boss }); if (e.side !== this.side) { if (player !== undefined || e.boss) { this.stats.ground++; this.combo++; this.comboT = 5; this.addScore(e.score, e.x, e.y + 10, e.z, player); } if (e.target) this.bombed++; if (e.boss) this.bossDown(); } else { this.shake = Math.max(this.shake, 0.4); if (e.protect) this.emit('lostally', { kind: e.kind }); } return; }
    const bomber = PLANES[e.type].role === 'bomber', dead = { x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, id: e.id, kind: e.type, boss: e.boss, player: e.player, big: bomber ? 1.6 : 1 };
    e.dead = 0; e.spin = (this.r() - 0.5) * 5; e.boom = this.railed ? 0.8 + this.r() * 0.5 : this.r() < 0.35 ? 0 : 3 + this.r() * 4; if (e.boss) e.boom = 2.2; this.emit('down', dead);
    if (!this.railed || this.kind === 'gunner') { const n = Math.min(3, PLANES[e.type].crew); for (let i = 0; i < n; i++) if (e.player !== undefined || e.boss || this.r() < 0.72) this.chutes.push({ x: e.x, y: e.y, z: e.z, vx: e.vx * 0.5 + (this.r() - 0.5) * 20, vy: 8, vz: e.vz * 0.5 + (this.r() - 0.5) * 20, t: -0.6 - i * 0.7, id: this.id++, side: e.side }); }
    if (e.player !== undefined) { this.stats.lost++; e.respawn = 3.6; this.combo = 0; this.emit('playerdown', { player: e.player, lives: e.lives }); return; }
    if (e.side === this.side) { if (e.protect) this.emit('lostally', { kind: e.type }); return; }
    this.kill[player === undefined ? 1 : 0]++;
    if (player !== undefined) { this.stats.kills++; if (bomber) this.stats.bombers++; this.combo++; this.comboT = 7; this.stats.combo = Math.max(this.stats.combo, this.combo); this.addScore((e.boss ? 5000 : bomber ? 500 : e.type === 'bf110' ? 350 : 250) * (this.railed && !e.boss ? 0.6 : 1), e.x, e.y, e.z, player); }
    if (e.drop) this.pickups.push({ id: this.id++, kind: e.drop, x: e.x, y: this.kind === 'iso' ? Math.max(e.y, 20) : e.y, z: e.z, u: clamp(e.u, -80, 80), v: e.v, t: 0 });
    if (e.boss) this.bossDown();
  }
  bossDown() { this.stats.bosses++; this.boss = null; this.shake = 1; this.emit('bossdown'); }

  // --- players ----------------------------------------------------------------------------------
  /** Advances one player's aircraft; also used by online guests to predict. */
  flyPlayer(p, i, dt) {
    p.inv = Math.max(0, p.inv - dt); p.hurt = Math.max(0, (p.hurt || 0) - dt); p.t += dt; p.calm = (p.calm || 0) + dt;
    if (p.calm > 5 && p.hp < p.max * 0.75) p.hp = Math.min(p.max * 0.75, p.hp + this.diff.regen * dt);
    if (this.kind === 'free') this.flyFree(p, i, dt); else this.flyRail(p, i, dt);
  }
  flyFree(p, i, dt) {
    const q = PLANES[p.type], lim = 1.25; p.ax = lerp(p.ax, clamp(i.x || 0, -1, 1), damp(9, dt)); p.ay = lerp(p.ay, clamp(i.y || 0, -1, 1), damp(9, dt));
    if (i.trick && p.trick <= 0 && !(p.trickCool > 0)) { p.trickKind = Math.abs(p.ax) > 0.25 ? 'roll' : 'immel'; p.trickDir = p.ax >= 0 ? 1 : -1; p.trick = p.trickT = p.trickKind === 'roll' ? 0.85 : 1.5; p.trickCool = p.trick + 1.4; p.y0 = p.yaw; p.p0 = p.pitch; this.emit('trick', { id: p.id, player: p.player }); }
    p.trickCool = Math.max(0, (p.trickCool || 0) - dt);
    p.boosting = i.boost && !p.over; p.heat = clamp(p.heat + (p.boosting ? 0.17 * p.heatK : -0.13) * dt, 0, 1); if (p.heat >= 1) { p.over = true; this.emit('overheat', { player: p.player }); } if (p.over && p.heat < 0.45) p.over = false;
    const want = p.top * (p.boosting ? 1.5 : i.brake ? 0.62 : 1) * (p.hp < p.max * 0.25 ? 0.93 : 1); p.speed = lerp(p.speed, want, damp(1.6, dt)); p.speed = clamp(p.speed - Math.sin(p.pitch) * 20 * dt, 45, 220);
    const slow = clamp(1.25 - (p.speed / p.top - 1) * 0.45, 0.75, 1.25), turn = p.turn * slow;
    if (p.trick > 0) {
      p.trick -= dt; const k = 1 - p.trick / p.trickT, e = k * k * (3 - 2 * k);
      if (p.trickKind === 'roll') { p.roll = p.trickDir * e * Math.PI * 2; const s = Math.cos(p.yaw), c = Math.sin(p.yaw), v = Math.sin(k * Math.PI) * 74 * p.trickDir; p.x += s * v * dt; p.z += c * v * dt; p.inv = Math.max(p.inv, 0.05); }
      else { p.pitch = p.p0 * (1 - k) + Math.sin(k * Math.PI) * 1.42; p.yaw = k > 0.5 ? p.y0 + Math.PI : p.y0; p.roll = k > 0.5 ? Math.PI * (1 - (k - 0.5) * 2) : 0; if (k > 0.5 && !p.half) p.half = true; if (p.trick <= 0) { p.half = false; p.pitch = 0; } }
      if (p.trick <= 0) p.roll = wrap(p.roll);
    } else {
      p.roll = lerp(p.roll, p.ax * 1.28, damp(q.roll * 1.5, dt)); p.yaw = wrap(p.yaw + Math.sin(clamp(p.roll, -1.4, 1.4)) * turn * (0.55 + 0.45 * Math.abs(p.ax)) * dt);
      p.pitch = clamp(p.pitch + p.ay * turn * 0.86 * dt, -lim, lim); if (Math.abs(p.ay) < 0.08) p.pitch *= Math.exp(-dt * 0.55);
    }
    const f = fwd(p); p.vx = f.x * p.speed; p.vy = f.y * p.speed; p.vz = f.z * p.speed; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const gh = surface(p.x, p.z), top = 3200; if (p.y > top) { p.y = top; p.pitch = Math.min(p.pitch, 0); }
    if (p.y < gh + 40) p.pitch = Math.max(p.pitch, lerp(0.35, p.pitch, clamp((p.y - gh - 9) / 31, 0, 1))); // helps pulling up
    if (p.y < gh + 5) { p.y = gh + 5; p.pitch = 0.4; if (p.inv <= 0) { this.hit(p, 40); p.inv = 0.8; } this.emit('scrape', { x: p.x, y: gh, z: p.z, sea: gh <= 0 }); }
    // the edge of the battle area: turned back gently
    const m = this.m, R = m.radius || 9000, dx = p.x - m.place[0], dz = p.z - m.place[1], d = Math.hypot(dx, dz); p.out = d > R * 0.92; if (d > R) { const back = Math.atan2(-dx, dz); p.yaw = wrap(p.yaw + clamp(wrap(back - p.yaw), -1, 1) * 1.6 * dt); }
  }
  flyRail(p, i, dt) {
    const k = this.kind, R = RAIL[k];
    p.ax = lerp(p.ax, clamp(i.x || 0, -1, 1), damp(k === 'gunner' ? 16 : 10, dt)); p.ay = lerp(p.ay, clamp(i.y || 0, -1, 1), damp(k === 'gunner' ? 16 : 10, dt)); p.trickCool = Math.max(0, (p.trickCool || 0) - dt);
    if (k === 'gunner') {
      if (i.aim) { p.gy = clamp(i.aim[0], -1.35, 1.35); p.gp = clamp(i.aim[1], -0.35, 1.05); } else { const s = i.boost ? 0.55 : 1; p.gy = clamp((p.gy || 0) + p.ax * 1.5 * s * dt, -1.35, 1.35); p.gp = clamp((p.gp || 0.05) + p.ay * 1.15 * s * dt, -0.35, 1.05); }
      p.u = Math.sin(p.t * 0.5) * 5; p.roll = Math.sin(p.t * 0.5 + 1) * 0.05; p.y = this.alt + Math.sin(p.t * 0.7) * 2; p.v = 0;
    } else if (k === 'bomb') { p.u = clamp(p.u + p.ax * 58 * dt, -300, 300); p.roll = p.ax * 0.2; p.push = lerp(p.push || 0, p.ay, damp(2, dt)); this.rail.boost = p.push * 24; p.y = this.alt; }
    else {
      if (i.trick && p.trick <= 0 && !(p.trickCool > 0)) { p.trick = 0.7; p.trickDir = p.ax >= 0 ? 1 : -1; p.trickCool = 1.7; this.emit('trick', { id: p.id, player: p.player }); }
      const fast = i.brake ? 0.5 : 1, sp = p.top * 1.02 * fast; p.u = clamp(p.u + p.ax * sp * dt, -R.u, R.u); if (p.trick > 0) { p.trick -= dt; p.inv = Math.max(p.inv, 0.05); p.roll = p.trickDir * (1 - Math.max(0, p.trick) / 0.7) * Math.PI * 2; if (p.trick <= 0) p.roll = 0; } else p.roll = lerp(p.roll, p.ax * 0.75, damp(9, dt));
      if (k === 'scroll') { p.v = clamp(p.v + p.ay * sp * 0.92 * dt, R.lo, R.hi); p.pitch = lerp(p.pitch, p.ay * 0.1, damp(6, dt)); p.y = this.alt; } else {
        p.h = clamp((p.h ?? 80) + p.ay * 74 * dt, 14, 170); p.pitch = lerp(p.pitch, p.ay * 0.35, damp(7, dt)); const w = this.world(p.u, p.v), g = surface(w.x, w.z); p.y = lerp(p.y, g + p.h, damp(8, dt)); p.v = lerp(p.v, i.boost ? R.hi : -18, damp(1.6, dt)); if (p.y < g + 6) p.y = g + 6;
      }
    }
    const o = this.world(p.u, p.v); p.vx = (o.x - p.x) / dt; p.vz = (o.z - p.z) / dt; p.vy = 0; const V = this.rail.speed + (this.rail.boost || 0); if (Math.hypot(p.vx, p.vz) > 400) { p.vx = Math.sin(this.rail.yaw) * V; p.vz = -Math.cos(this.rail.yaw) * V; } p.x = o.x; p.z = o.z; p.yaw = this.rail.yaw + (k === 'scroll' || k === 'iso' ? p.ax * 0.1 : 0);
  }
  /** World direction and muzzle of the player's turret in the gunner scenes. */
  turret(p) { const y = this.rail.yaw + Math.PI + (p.gy || 0), t = p.gp || 0, c = Math.cos(t); return { x: p.x, y: p.y + 4.6, z: p.z, dx: Math.sin(y) * c, dy: Math.sin(t), dz: -Math.cos(y) * c }; }
  weapons(p, i, dt) {
    const g = PLANES[p.type].guns; p.cool -= dt; p.bombCool = (p.bombCool || 0) - dt; p.specCool = (p.specCool || 0) - dt;
    if (this.kind === 'gunner') {
      p.gheat = clamp((p.gheat || 0) + (p.firing ? 0.2 * p.heatK : -0.4) * dt, 0, 1); if (p.gheat >= 1) p.jam = true; if (p.jam && p.gheat < 0.35) p.jam = false; p.firing = i.fire && !p.jam;
      if (p.firing && p.cool <= 0) { p.cool = 0.06; const t = this.turret(p); let d = t; let best = 0.03 + this.diff.assist * 0.7; for (const e of this.foes(p.side)) { const X = e.x - t.x, Y = e.y - t.y, Z = e.z - t.z, l = Math.hypot(X, Y, Z), T = l / 640, a = X + (e.vx - p.vx) * T, b = Y + (e.vy - p.vy) * T, c = Z + (e.vz - p.vz) * T, m = Math.hypot(a, b, c), an = Math.acos(clamp((a * t.dx + b * t.dy + c * t.dz) / m, -1, 1)); if (l < 800 && an < best) { best = an; d = { dx: a / m, dy: b / m, dz: c / m }; } } p.gun++; this.shoot(p, d.dx, d.dy, d.dz, { x: t.x + t.dx * 3, y: t.y + t.dy * 3 - 0.5, z: t.z + t.dz * 3, dmg: 9 * (p.dmg / g.dmg), spread: 0.006, speed: 640 }); this.emit('gun', { id: p.id, player: p.player, turret: true }); }
    } else if (this.kind === 'bomb') { if ((i.fire || i.alt) && p.cool <= 0 && p.bombs > 0) { p.cool = 0.34; p.bombs--; this.dropBomb(p); } if (p.bombs < p.maxBombs) { p.reload = (p.reload || 0) + dt; if (p.reload > 2.4) { p.reload = 0; p.bombs++; } } }
    else {
      if (i.fire && p.cool <= 0 && p.trick <= 0) { p.cool = this.railed ? 0.1 : g.rate; this.fireGuns(p); p.firing = true; } else if (!i.fire) p.firing = false;
      if (i.alt && p.specCool <= 0) { if (PLANES[p.type].bombs) { if (p.bombs > 0) { p.specCool = 0.45; p.bombs--; this.dropBomb(p); } } else if (p.special > 0) { p.specCool = 1.5; this.special(p); } }
      if (PLANES[p.type].bombs && p.bombs < p.maxBombs) { p.reload = (p.reload || 0) + dt; if (p.reload > (this.railed ? 1.6 : 6)) { p.reload = 0; p.bombs++; } }
    }
    if (i.order) { const o = ['cover', 'attack', 'form']; this.order = o[(o.indexOf(this.order) + 1) % 3]; this.emit('order', { order: this.order }); }
    if (i.formation) { const o = ['finger', 'vic', 'astern', 'abreast']; this.form = o[(o.indexOf(this.form) + 1) % 4]; this.emit('formation', { form: this.form }); }
  }
  /** Rear gunners of crewed aircraft. */
  gunners(p, dt) {
    const T = PLANES[p.type].turrets; if (!T || (this.kind === 'gunner' && p.player !== undefined)) return; if (this.kind === 'scroll') return;
    T.forEach((t, k) => {
      p.tw[k] -= dt; if (p.tw[k] > 0) return; const s = t.dir ? -1 : 1, f = fwd(p); let best = null, bd = 560;
      for (const e of this.planes) { if (e.side === p.side || e.hp <= 0) continue; const X = e.x - p.x, Y = e.y - p.y, Z = e.z - p.z, d = Math.hypot(X, Y, Z); if (d < bd && (X * f.x + Y * f.y + Z * f.z) * s / d > Math.cos(t.arc)) { bd = d; best = e; } }
      if (!best) { p.tw[k] = 0.4; return; } const pl = p.player !== undefined; p.burst = (p.burst || 0) + 1; p.tw[k] = p.burst % 9 === 0 ? 1.6 / (pl ? 1.5 : this.diff.fire) : 0.12;
      const l = bd / 560, X = best.x + (best.vx - p.vx) * l - p.x, Y = best.y + (best.vy - p.vy) * l - p.y, Z = best.z + (best.vz - p.vz) * l - p.z, m = Math.hypot(X, Y, Z); this.shoot(p, X / m, Y / m, Z / m, { y: p.y + t.at[1] * SCALE, dmg: pl ? 5 : 2.6 * this.dmgTo(p), spread: 0.03 / Math.max(0.4, p.skill), speed: 560, life: 1.1 });
    });
  }
  /** Damage factor for shots fired by an aircraft (enemies follow the difficulty). */
  dmgTo(p) { return p.side === this.side ? 1 : this.diff.dmg; }

  // --- the clock ------------------------------------------------------------------------------------
  step(inputs, dt = DT) {
    this.t += dt; this.shake = Math.max(0, this.shake - dt * 1.4); if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.combo = 0;
    if (this.railed) { const V = (this.rail.speed + (this.rail.boost || 0)) * (this.boss?.ground && this.kind !== 'bomb' ? 0.0 : 1); this.rail.v = lerp(this.rail.v ?? V, V, damp(1.5, dt)); if (this.m.river) { const x = this.rail.x - 420, w = Math.atan2(x - this.rail.x, -(thamesZ(x) - this.rail.z)); this.rail.yaw = wrap(this.rail.yaw + clamp(wrap(w - this.rail.yaw), -0.22, 0.22) * dt * 1.6); this.rail.s -= this.rail.v * dt * (1 + Math.sin(this.rail.yaw)); } this.rail.x += Math.sin(this.rail.yaw) * this.rail.v * dt; this.rail.z -= Math.cos(this.rail.yaw) * this.rail.v * dt; this.rail.s += this.rail.v * dt; }
    for (const p of this.planes) {
      if (p.hp <= 0) { this.wreck(p, dt); continue; } p.hitT = Math.max(0, (p.hitT || 0) - dt);
      if (p.player !== undefined) { const i = inputs[p.player] || {}; this.flyPlayer(p, i, dt); if (this.state !== 'lost') this.weapons(p, i, dt); } else { p.t += dt; p.inv = Math.max(0, p.inv - dt); if (p.boss) bossAI(this, p, dt); else if (this.railed) railAI(this, p, dt); else flyAI(this, p, dt); }
      this.gunners(p, dt);
    }
    this.collide(dt); this.groundStep(dt); this.moveBombs(dt); this.moveBullets(dt); this.moveChutes(dt); this.movePickups(dt);
    this.planes = this.planes.filter((p) => !p.gone); this.flow(dt);
  }
  wreck(p, dt) {
    p.dead += dt; p.boom -= dt;
    if (!this.railed || this.kind === 'gunner') { p.vy -= G * 2.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.pitch = lerp(p.pitch, -1.1, damp(0.7, dt)); p.roll += p.spin * dt; } else { const V = this.rail.v; p.v += (p.player !== undefined ? -10 : -34) * dt; p.y -= (12 + 60 * p.dead) * dt; p.roll += p.spin * dt; p.pitch = lerp(p.pitch, -0.6, damp(1, dt)); const o = this.world(p.u, p.v); p.x = o.x; p.z = o.z; p.vx = Math.sin(this.rail.yaw) * V; p.vz = -Math.cos(this.rail.yaw) * V; }
    const g = surface(p.x, p.z); if (!p.blown && (p.boom <= 0 || p.y < g + 2)) { p.blown = true; const low = p.y < g + 4; this.emit('explode', { x: p.x, y: Math.max(p.y, g + 1), z: p.z, vx: low ? 0 : p.vx, vy: 0, vz: low ? 0 : p.vz, size: p.boss ? 4 : PLANES[p.type].role === 'bomber' ? 2.4 : 1.3, sea: low && g <= 0, land: low && g > 0, id: p.id }); if (p.player === undefined) p.gone = true; }
    if (p.player !== undefined) { p.respawn -= dt; if (p.respawn <= 0 && this.state === 'play') { if (p.lives > 0) { p.lives--; p.hp = p.max; p.dead = undefined; p.blown = false; p.inv = 4; p.trick = 0; p.over = false; p.bombs = p.maxBombs; const x = p.x, z = p.z; this.place(p, p.player); if (!this.railed) { const m = this.m, d = Math.hypot(x - m.place[0], z - m.place[1]) || 1, k = Math.min(1, 4000 / d); p.x = m.place[0] + (x - m.place[0]) * k; p.z = m.place[1] + (z - m.place[1]) * k; p.y = Math.max(this.alt, surface(p.x, p.z) + 250); const e = this.foes(p.side)[0]; if (e) p.yaw = Math.atan2(e.x - p.x, -(e.z - p.z)); } this.emit('respawn', { player: p.player }); } else p.out = true; } }
  }
  collide(dt) {
    const L = this.planes; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.side === b.side || a.hp <= 0 || b.hp <= 0 || a.inv > 0 || b.inv > 0) continue; const r = (PLANES[a.type].size[0] * (a.big || 1) + PLANES[b.type].size[0] * (b.big || 1)) * SCALE * 0.36; if (Math.abs(a.y - b.y) < r * 0.6 && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < r) { this.emit('spark', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, n: 14 }); const d = this.railed ? 45 : 60; this.hit(a, a.player !== undefined ? d * Math.min(1, this.diff.dmg) : d * 2, b.id, b.player); this.hit(b, b.player !== undefined ? d * Math.min(1, this.diff.dmg) : d * 2, a.id, a.player); for (const p of [a, b]) if (p.hp > 0) p.inv = 1; } }
    if (this.kind === 'iso' || this.kind === 'free') for (const p of this.players) { if (p.hp <= 0 || p.inv > 0) continue; for (const g of this.ground) if (g.hp > 0 && g.side !== this.side && Math.hypot(g.x - p.x, g.z - p.z) < g.r * 0.55 + 4 && p.y > g.y - 6 && p.y < g.y + g.h * 0.8) { this.hit(p, 30 * Math.min(1, this.diff.dmg)); p.inv = 1.2; if (g.kind === 'balloon') this.hit(g, 99, p.id, p.player); break; } }
  }
  groundStep(dt) {
    for (const g of this.ground) {
      if (g.hp <= 0) { if (['freighter', 'destroyer', 'eboat', 'cruiser'].includes(g.kind)) { g.sink = (g.sink || 0) + dt; } continue; } g.t += dt;
      if (g.sp) { g.x += Math.sin(g.yaw) * g.sp * dt; g.z -= Math.cos(g.yaw) * g.sp * dt; if (g.t % 1 < dt && height(g.x + Math.sin(g.yaw) * 300, g.z - Math.cos(g.yaw) * 300) > -8 && g.y <= 0) g.yaw += 0.12; }
      if (!g.aa) continue; g.cool -= dt; if (g.cool > 0) continue; const foes = this.planes.filter((p) => p.side !== g.side && p.hp > 0); if (!foes.length) { g.cool = 1; continue; }
      const enemy = g.side !== this.side, k = enemy ? this.diff.fire : 0.8; let e = null, d = 1e9; for (const p of foes) { const q = Math.hypot(p.x - g.x, p.z - g.z); if (q < d) { d = q; e = p; } }
      if (this.kind === 'scroll' || this.kind === 'iso') {
        const l = this.local(g.x, g.z); if (Math.abs(l.v) > 130 || l.v < -45) { g.cool = 0.3; continue; } if (g.boss) { this.groundBoss(g, e, k); continue; }
        g.cool = (1.9 + this.r()) / k; const Y = this.kind === 'scroll' ? this.alt : g.y + 5, X = e.x - g.x, Z = e.z - g.z, H = this.kind === 'scroll' ? 0 : e.y - Y, m = Math.hypot(X, H, Z) || 1; this.orb({ side: g.side, id: g.id, x: g.x, y: Y, z: g.z }, X / m, H / m, Z / m, 82, 9);
      } else {
        const R = g.boss ? 5000 : 2400; if (d > R) { g.cool = 0.7; continue; } g.cool = (g.boss ? 0.45 : 1.5 + this.r() * 1.5) / k; const T = 1.1, s = (enemy ? 75 / this.diff.aim : 130) * (this.kind === 'bomb' ? 1.7 : 1), x = e.x + e.vx * T + (this.r() - 0.5) * s * 2, y = e.y + e.vy * T + (this.r() - 0.5) * s, z = e.z + e.vz * T + (this.r() - 0.5) * s * 2;
        this.emit('aagun', { x: g.x, y: g.y + 4, z: g.z }); (this.flak ||= []).push({ x, y, z, t: T, team: g.side });
      }
    }
    if (this.flak?.length) { for (const f of this.flak) if ((f.t -= dt) <= 0) { this.emit('flak', f); for (const p of this.planes) if (p.side !== f.team && p.hp > 0) { const d = Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z); if (d < 42) this.hit(p, (1 - d / 60) * 11 * (f.team === this.side ? 1.5 : this.diff.dmg)); else if (d < 120 && p.player !== undefined) this.shake = Math.max(this.shake, 0.2 * (1 - d / 120)); } } this.flak = this.flak.filter((f) => f.t > 0); }
  }
  groundBoss(g, e, k) {
    const low = g.hp < g.max * 0.5; g.pat = ((g.pat || 0) + 1) % 40; g.cool = (low ? 0.42 : 0.6) / k; const Y = this.kind === 'scroll' ? this.alt : g.y + 14, L = 70, s = Math.sin(g.yaw), c = -Math.cos(g.yaw), o = (g.pat % 3 - 1) * L * 0.55, x = g.x + s * o, z = g.z + c * o, a = Math.atan2(e.x - x, -(e.z - z)), H = this.kind === 'scroll' ? 0 : clamp((e.y - Y) / Math.max(60, Math.hypot(e.x - x, e.z - z)), -0.6, 0.9);
    const n = g.pat % 10 === 0 ? 11 : g.pat % 5 === 0 ? 5 : 1; for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * (n > 5 ? 0.3 : 0.17); this.orb({ side: g.side, id: g.id, x, y: Y, z }, Math.sin(b), H, -Math.cos(b), n > 1 ? 66 : 92, 10); } this.emit('aagun', { x, y: Y, z, big: true });
  }
  /** A slow, visible shell of the scrolling scenes. */
  orb(p, dx, dy, dz, sp, dmg) { const V = this.rail.v ?? this.rail.speed; this.bullets.push({ x: p.x, y: p.y, z: p.z, vx: dx * sp + Math.sin(this.rail.yaw) * V, vy: dy * sp, vz: dz * sp - Math.cos(this.rail.yaw) * V, life: 4, dmg: dmg * this.diff.dmg, own: p.id, side: p.side === 'raf' ? 0 : 1, team: p.side, orb: true, age: 0 }); }

  moveBullets(dt) {
    const out = [];
    for (const b of this.bullets) {
      b.life -= dt; b.age += dt; if (b.life <= 0) continue; const x0 = b.x, y0 = b.y, z0 = b.z; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (!this.railed) b.vy -= G * 0.6 * dt; let hit = false;
      for (const p of this.planes) {
        if (p.side === b.team || p.hp <= 0) continue; const S = PLANES[p.type].size, k = SCALE * (p.big || 1), R = Math.max(S[0], S[2]) * k + 2; if (Math.abs(b.x - p.x) > R + 16 || Math.abs(b.y - p.y) > R + 16 || Math.abs(b.z - p.z) > R + 16) continue;
        // closest approach relative to the target's own motion, in its axes
        const px = p.x - x0, py = p.y - y0, pz = p.z - z0, dx = (b.vx - p.vx) * dt, dy = (b.vy - p.vy) * dt, dz = (b.vz - p.vz) * dt, l = dx * dx + dy * dy + dz * dz, t = clamp((px * dx + py * dy + pz * dz) / (l || 1), 0, 1), X = dx * t - px, Y = dy * t - py, Z = dz * t - pz, a = axes(p); const pl = p.player !== undefined, sh = b.orb && pl ? 0.42 : pl ? 0.8 : 1.12;
        const lx = (X * a.r.x + Y * a.r.y + Z * a.r.z) / (S[0] * k * sh), ly = (X * a.u.x + Y * a.u.y + Z * a.u.z) / (this.kind === 'scroll' ? 40 : (S[1] * k + 1.2) * sh), lz = (X * a.f.x + Y * a.f.y + Z * a.f.z) / (S[2] * k * sh);
        if (lx * lx + ly * ly + lz * lz < 1) { hit = true; this.hit(p, b.dmg, b.own, b.player); this.emit('spark', { x: x0 + dx * t, y: y0 + dy * t, z: z0 + dz * t, n: b.orb ? 6 : 3, vx: p.vx, vy: p.vy, vz: p.vz, player: b.player, tgt: p.player }); break; }
      }
      if (hit) continue;
      if (this.kind !== 'bomb' && this.kind !== 'gunner') for (const g of this.ground) { if (g.hp <= 0 || g.side === b.team || g.max > 1e8) continue; if (this.kind === 'scroll' && !g.boss && g.kind !== 'balloon') continue; if (Math.hypot(b.x - g.x, b.z - g.z) < g.r * 0.75 && (this.kind === 'scroll' || (b.y > g.y - 6 && b.y < g.y + g.h + 3))) { hit = true; this.hit(g, b.dmg, b.own, b.player); this.emit('spark', { x: b.x, y: b.y, z: b.z, n: 3, vx: 0, vy: 0, vz: 0, player: b.player }); break; } }
      if (hit) continue; const gh = b.y < 220 ? surface(b.x, b.z) : -1; if (b.y < gh) { if (this.r() < 0.6) this.emit('impact', { x: b.x, y: gh, z: b.z, sea: gh <= 0 }); continue; } out.push(b);
    }
    this.bullets = out;
  }
  moveBombs(dt) {
    this.bombs = this.bombs.filter((b) => {
      b.t += dt; b.vy -= b.g * dt; if (this.kind === 'free') { b.vx *= 1 - 0.1 * dt; b.vz *= 1 - 0.1 * dt; } b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const g = surface(b.x, b.z); if (b.y > g && !this.ground.some((e) => e.hp > 0 && e.side !== b.team && b.y < e.y + e.h * 0.7 && Math.hypot(e.x - b.x, e.z - b.z) < e.r * 0.8)) return true;
      this.emit('bomb', { x: b.x, y: Math.max(g, b.y), z: b.z, sea: g <= 0 }); if (this.players.some((p) => Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) < 500)) this.shake = Math.max(this.shake, 0.22); let any = false;
      for (const e of this.ground) { if (e.hp <= 0 || e.side === b.team) continue; const d = Math.hypot(e.x - b.x, e.z - b.z) - e.r * 0.6; if (d < b.r) { any = true; this.hit(e, b.dmg * (1 - Math.max(0, d) / b.r * 0.6) * (b.player === undefined ? (b.team === this.side ? 0.7 : 0.16 * this.diff.dmg + 0.05) : 1), b.own, b.player); } } if (b.player !== undefined) { this.stats.shots++; if (any) this.stats.hits++; } return false;
    });
  }
  moveChutes(dt) { this.chutes = this.chutes.filter((c) => { c.t += dt; if (c.t < 0) { c.vy -= G * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; } else { c.vy = lerp(c.vy, -7, damp(2, dt)); c.vx *= 1 - dt; c.vz *= 1 - dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; } return c.y > surface(c.x, c.z) && c.t < 60; }); }
  movePickups(dt) { this.pickups = this.pickups.filter((q) => { q.t += dt; q.v -= 16 * dt; const o = this.world(q.u, q.v); q.x = o.x; q.z = o.z; if (this.kind === 'iso') { const p = this.players[0]; q.y = lerp(q.y, p.y, damp(1.2, dt)); } else q.y = this.alt; for (const p of this.players) if (p.hp > 0 && Math.hypot(p.u - q.u, p.v - q.v) < 20) { if (q.kind === 'repair') p.hp = Math.min(p.max, p.hp + p.max * 0.4); if (q.kind === 'guns') { if (p.power < 3) p.power++; else this.addScore(500, q.x, q.y, q.z); } if (q.kind === 'special') { p.special++; p.bombs = p.maxBombs; } this.emit('pickup', { kind: q.kind, player: p.player, x: q.x, y: q.y, z: q.z }); return false; } return q.v > -90; }); }

  // --- waves and goals -----------------------------------------------------------------------------------
  enemies() { let n = 0; for (const p of this.planes) if (p.side === this.foe && p.hp > 0) n++; return n; }
  goal() { // progress for the HUD
    const m = this.m, w = m.waves || [], g = m.goal || {}; const out = { enemies: this.enemies(), wave: Math.min(this.waveI, w.length) + this.loop * w.length, waves: this.endless ? 0 : w.length };
    if (g.targets) { out.targets = this.bombed; out.need = g.targets; } if (g.protect) { const a = [...this.ground, ...this.planes].filter((e) => e.protect); out.alive = a.filter((e) => e.hp > 0).length + (this.home || 0); out.min = g.protect; } if (g.length) out.dist = clamp(this.rail.s / g.length, 0, 1); if (g.time) out.time = Math.max(0, g.time - this.t); return out;
  }
  flow(dt) {
    if (this.state !== 'play') { this.endT += dt; return; }
    const m = this.m, W = m.waves || [], g = m.goal || {}; this.waveT += dt;
    if (this.waveI < W.length) { const w = W[this.waveI], clear = this.enemies() === 0; if (this.railed ? (w.s !== undefined ? this.rail.s >= w.s : this.waveT >= (w.t ?? 6) || (clear && this.waveT > 1.6)) && !(this.boss && !w.with) : this.waveI === 0 ? this.t >= (w.t || 0) : clear ? this.waveT > 2 : this.waveT >= (w.t || 70)) { this.waveI++; this.waveT = 0; for (const s of w.list) this.spawn(s, s.ally); for (const e of w.ground || []) this.addGround({ ...e, s: e.v || 0 }); this.emit('wave', { i: this.waveI, n: W.length, msg: w.msg }); } }
    else if (this.endless && this.enemies() <= 1) { this.loop++; this.waveI = 0; this.waveT = 0; this.diff = { ...this.diff, hp: this.diff.hp * 1.12, fire: this.diff.fire * 1.08, count: this.diff.count * 1.08, aim: this.diff.aim * 1.04 }; this.addScore(1000); this.emit('loop', { n: this.loop + 1 }); }
    if (this.players.every((p) => p.hp <= 0 && p.lives <= 0 && p.respawn <= 0.8)) return this.finish('lost', 'down');
    const o = this.goal(); if (g.protect && o.alive < g.protect) return this.finish('lost', 'protect');
    if (this.endless) return;
    if (g.length && this.rail.s >= g.length && !this.boss && this.waveI >= W.length) return this.finish(g.targets && this.bombed < g.targets ? 'lost' : 'won', 'targets');
    if (g.time && this.t >= g.time) return this.finish('won');
    if (g.length || g.time) return;
    if (this.waveI >= W.length && !this.boss && !(g.targets && this.bombed < g.targets) && (this.enemies() === 0 || (g.targets && !W.length))) this.finish('won');
    if (g.targets && this.bombed >= g.targets && !this.boss && this.waveI >= W.length) this.finish('won');
  }
  finish(state, why) {
    if (this.state !== 'play') return; this.state = state; this.why = why; this.endT = 0; const a = [...this.ground, ...this.planes].filter((e) => e.protect && e.hp > 0).length + (this.home || 0); this.stats.saved = a;
    if (state === 'won') { const acc = this.stats.shots ? this.stats.hits / this.stats.shots : 0; this.stats.acc = acc; this.bonus = { base: 1000, alive: a * 200, acc: Math.round(Math.min(1, acc * (this.kind === 'free' ? 2.5 : 1.4)) * 1000 / 50) * 50, nolost: this.stats.lost ? 0 : 1500 }; this.score += Math.round(Object.values(this.bonus).reduce((x, y) => x + y, 0) * this.diff.score / 5) * 5; } this.emit('end', { state, why });
  }
}
