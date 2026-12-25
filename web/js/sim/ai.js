// Computer pilots: dogfighting, formation flying, bombing runs, the attack
// paths of the scrolling scenes, bosses, and the autopilot of the demo.
import { clamp, damp, lerp, wrap } from '../util.js';
import { PLANES } from '../data/planes.js';
import { surface } from './world.js';

/** Turns an aircraft towards a direction and flies it. */
export function steer(p, dx, dy, dz, dt, speed, turn = p.turn) {
  const h = Math.hypot(dx, dz), wy = Math.atan2(dx, -dz), wp = clamp(Math.atan2(dy, h), -1.1, 1.1); const e = wrap(wy - p.yaw), r = clamp(e * 2.4, -1, 1) * turn;
  p.rate = lerp(p.rate || 0, r, damp(3.5, dt)); p.yaw = wrap(p.yaw + p.rate * dt); p.pitch += clamp((wp - p.pitch) * 2.2, -1, 1) * turn * 0.8 * dt; p.roll = lerp(p.roll, clamp(p.rate / turn * 1.35, -1.35, 1.35), damp(4, dt)); p.speed = lerp(p.speed, speed, damp(1.1, dt));
  const c = Math.cos(p.pitch); p.vx = Math.sin(p.yaw) * c * p.speed; p.vy = Math.sin(p.pitch) * p.speed; p.vz = -Math.cos(p.yaw) * c * p.speed; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const g = surface(p.x, p.z) + 14; if (p.y < g) { p.y = g; p.pitch = Math.max(p.pitch, 0.2); }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const find = (S, id) => S.planes.find((q) => q.id === id && q.hp > 0);

function pick(S, p) { // the best target: near, in front, bombers for the defenders
  let best = null, bs = 1e9; const s = Math.sin(p.yaw), c = -Math.cos(p.yaw);
  for (const e of S.planes) { if (e.side === p.side || e.hp <= 0) continue; const X = e.x - p.x, Z = e.z - p.z, d = dist(p, e), f = (X * s + Z * c) / (d + 1); let v = d * (1.4 - 0.5 * f); if (e.player !== undefined) v *= p.boss ? 0.4 : 0.8; if (PLANES[e.type].role === 'bomber') v *= p.side === 'raf' ? 0.65 : 1.2; v *= 1 + 0.35 * S.planes.filter((o) => o.foe === e.id && o !== p).length; if (v < bs) { bs = v; best = e; } }
  return best;
}
function shootAt(S, p, e, d, dt, k = 1) {
  const g = PLANES[p.type].guns, t = d / 640, X = e.x + (e.vx - p.vx) * t - p.x, Y = e.y + (e.vy - p.vy) * t - p.y, Z = e.z + (e.vz - p.vz) * t - p.z, m = Math.hypot(X, Y, Z), c = Math.cos(p.pitch), dot = (X * Math.sin(p.yaw) * c + Y * Math.sin(p.pitch) - Z * Math.cos(p.yaw) * c) / m;
  p.cool -= dt; if (p.cool > 0 || d > 620 || dot < 0.985) return dot;
  p.burst = (p.burst || 0) + 1; const enemy = p.side !== S.side, n = enemy ? 10 + 5 * S.diff.fire : 16; if (p.burst > n) { p.burst = 0; p.cool = (1.1 + S.r()) / (enemy ? S.diff.fire * k : 1); return dot; }
  p.cool = g.rate * 1.7; p.gun++; const side = p.gun % 2 ? 1 : -1, off = side * PLANES[p.type].size[0] * 0.7; S.shoot(p, X / m, Y / m, Z / m, { x: p.x + Math.cos(p.yaw) * off, z: p.z + Math.sin(p.yaw) * off, y: p.y - 0.4, dmg: g.dmg * (enemy ? S.dmgTo(p) * 0.75 : 0.95 * p.skill), spread: 0.021 / Math.max(0.35, p.skill), big: g.cannon && p.gun % 2 }); if (p.gun % 2) S.emit('gun', { id: p.id, cannon: !!g.cannon, x: p.x, y: p.y, z: p.z }); return dot;
}
function dogfight(S, p, dt, k = 1) {
  const q = PLANES[p.type]; p.think = (p.think || 0) - dt; let e = p.foe && find(S, p.foe); if (!e || p.think <= 0) { p.think = 2.5 + S.r() * 2; e = pick(S, p); p.foe = e?.id; } if (!e) return false;
  if (p.hitT > 0 && !(p.evade > 0) && S.r() < 0.05 * p.skill) { p.evade = 1.2 + S.r() * 1.6; p.ev = [S.r() < 0.5 ? -1 : 1, (S.r() - 0.55) * 1.2]; }
  const d = dist(p, e);
  if (p.evade > 0) { p.evade -= dt; const a = p.yaw + p.ev[0] * 1.5, low = p.y < surface(p.x, p.z) + 160; steer(p, Math.sin(a), low ? 0.4 : p.ev[1], -Math.cos(a), dt, q.speed * 1.15, p.turn * 1.15); return true; }
  if (d < 85 && !(p.extend > 0)) { p.extend = 1.6 + S.r() * 1.2; p.ev = [S.r() < 0.5 ? -1 : 1, S.r() < 0.6 ? 0.45 : -0.25]; }
  if (p.extend > 0) { p.extend -= dt; const a = p.yaw + p.ev[0] * 0.7; steer(p, Math.sin(a), p.y < surface(p.x, p.z) + 160 ? 0.5 : p.ev[1], -Math.cos(a), dt, q.speed * 1.2); return true; }
  const t = Math.min(d / 640, 1.4), w = Math.sin(S.t * 1.3 + p.id) * (d * 0.05) / Math.max(0.5, p.skill), X = e.x + (e.vx - p.vx) * t - p.x + w, Y = e.y + (e.vy - p.vy) * t - p.y + w * 0.5, Z = e.z + (e.vz - p.vz) * t - p.z; const low = surface(p.x + p.vx * 1.5, p.z + p.vz * 1.5) + 70;
  steer(p, X, p.y < low ? Math.max(Y, d * 0.35) : Y, Z, dt, d > 700 ? q.speed * 1.25 : clamp(e.speed * 1.06, q.speed * 0.7, q.speed * 1.15)); shootAt(S, p, e, d, dt, k); return true;
}
export function flyAI(S, p, dt) {
  const q = PLANES[p.type];
  if (p.mode === 'wing') { // the player's wingmen
    const l = S.players[0]; if (S.order !== 'form') { const near = S.foes(p.side).some((e) => dist(e, S.order === 'attack' ? p : l) < (S.order === 'attack' ? 3500 : 1100)); if (near && dogfight(S, p, dt)) return; } follow(S, p, l, p.wing, S.form, dt); return;
  }
  const lead = p.lead && find(S, p.lead);
  if (p.role === 'bomb') {
    if (lead && !p.done) { follow(S, p, lead, p.slotI, p.form, dt); if (lead.dropping && p.bombs > 0) drop(S, p, dt); if (lead.done) p.done = true; return; }
    if (p.done) { p.bye = (p.bye || 0) + dt; const a = p.home ??= p.yaw + Math.PI * (p.slotI % 2 ? 0.8 : -0.8); steer(p, Math.sin(a), 0.03, -Math.cos(a), dt, q.speed * 1.1, q.turn * 0.6); if (p.bye > 34) { p.gone = true; if (p.protect) S.home = (S.home || 0) + 1; S.escaped++; S.emit('escaped', { protect: p.protect, side: p.side }); } return; }
    let t = p.tgt; if (!t || t.hp <= 0) { t = p.tgt = S.targetOf(t?.kind || 'any'); } const X = t.x - p.x, Z = t.z - p.z, d = Math.hypot(X, Z), dive = p.type === 'ju87', H = p.cruise ??= p.y;
    if (dive && d < 620) p.diving = true; if (p.diving) { const gy = surface(p.x, p.z); if (p.y > gy + 210 && d < 1100 && !p.pull) { steer(p, X, -(p.y - gy) * 1.05, Z, dt, 125, q.turn * 1.3); if (!p.siren) { p.siren = true; S.emit('siren', { id: p.id, x: p.x, y: p.y, z: p.z }); } if (d < 210) { drop(S, p, dt, 1); p.pull = true; } return; } p.pull = true; if (p.bombs > 0) drop(S, p, dt, 1); p.done = true; return; }
    const T = Math.sqrt(2 * Math.max(10, p.y - surface(t.x, t.z)) / 22), lead2 = p.speed * T; p.dropping = d < lead2 + 130 && d > 30; if (p.dropping && p.bombs > 0) drop(S, p, dt); if (d < Math.max(120, lead2 - 160) || (d < 700 && p.bombs <= 0)) p.done = true; steer(p, X, (H - p.y) * 1.2, Z, dt, q.speed, q.turn * 0.7); return;
  }
  if (p.role === 'escort') { const b = S.planes.find((e) => e.side === p.side && e.hp > 0 && PLANES[e.type].role === 'bomber' && !e.done); const near = S.foes(p.side).some((e) => dist(e, p) < 1300); if (b && !near) { const o = S.slot(b, p.slotI, 'abreast'); goTo(p, o.x, b.y + 90, o.z, dt, b); return; } }
  if (lead && lead.role === p.role && p.t < 12) { const near = S.foes(p.side).some((e) => dist(e, p) < 1500); if (!near) { follow(S, p, lead, p.slotI, p.form, dt); return; } }
  if (!dogfight(S, p, dt)) { const a = S.t * 0.12 + p.id, m = S.m.place; goTo(p, m[0] + Math.sin(a) * 1500, S.alt + 60, m[1] + Math.cos(a) * 1500, dt, p); }
}
function drop(S, p, dt, n = 0) { p.dc = (p.dc || S.r() * 0.3) - dt; if (p.dc > 0 || p.bombs <= 0) return; p.dc = 0.32; p.bombs = n ? 0 : p.bombs - 1; S.dropBomb(p); }
function goTo(p, x, y, z, dt, l) { const X = x - p.x, Y = y - p.y, Z = z - p.z, d = Math.hypot(X, Y, Z), q = PLANES[p.type]; steer(p, X + l.vx * 1.2, Y, Z + l.vz * 1.2, dt, clamp(l.speed + d * 0.25, q.speed * 0.6, q.speed * 1.45)); }
function follow(S, p, l, i, form, dt) {
  const o = S.slot(l, i, form), X = o.x - p.x, Y = o.y - p.y, Z = o.z - p.z, d = Math.hypot(X, Y, Z); if (d > 260) { goTo(p, o.x, o.y, o.z, dt, l); return; }
  const f = clamp(l.speed + (X * Math.sin(l.yaw) - Z * Math.cos(l.yaw)) * 0.9, 40, 210), k = damp(1.3, dt); p.x += X * k * 0.35; p.z += Z * k * 0.35; p.y += Y * k; p.yaw = wrap(p.yaw + wrap(l.yaw - p.yaw) * damp(2, dt)); p.pitch = lerp(p.pitch, l.pitch, damp(2, dt)); p.roll = lerp(p.roll, clamp(l.roll, -1.4, 1.4), damp(3, dt)); p.speed = lerp(p.speed, f, damp(3, dt)); const c = Math.cos(p.pitch); p.vx = Math.sin(p.yaw) * c * p.speed; p.vy = Math.sin(p.pitch) * p.speed; p.vz = -Math.cos(p.yaw) * c * p.speed; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.y = Math.max(p.y, surface(p.x, p.z) + 30);
}

// --- scrolling scenes: positions follow a path in the moving frame ----------------------------------
const PATHS = { // (t, i, p) -> [u, v] ; ends when v or u leaves the field
  dive: (t, p) => [p.u0 + (p.i - (p.n - 1) / 2) * p.du + Math.sin(t * 1.3) * 12, 105 - 52 * t],
  sine: (t, p) => [p.u0 + Math.sin(t * 1.7 + p.i * 0.4) * 62 * p.flip, 105 - 38 * t],
  hook: (t, p) => { const a = Math.min(t / 2.4, 1), b = Math.max(0, t - 2.4); return [p.u0 * p.flip + (p.i - (p.n - 1) / 2) * p.du * 0.6 + p.flip * b * b * 34, 105 - a * 92 + b * 8]; },
  cross: (t, p) => [p.flip * (-150 + 62 * t), 42 - p.i * 4 + Math.sin(t * 1.4) * 16],
  rear: (t, p) => [p.u0 + (p.i - (p.n - 1) / 2) * p.du, t < 2.4 ? -110 + 56 * t : 24.4 + Math.sin((t - 2.4) * 1.6) * 6 + Math.max(0, t - 6) ** 2 * 14],
  hold: (t, p) => [p.u0 + (p.i - (p.n - 1) / 2) * p.du * 1.7 + Math.sin(t * 0.6 + p.i) * 14, (t < 2.6 ? 110 - 26 * t : 42.4) + Math.sin(t) * 3 + (t > 13 ? (t - 13) ** 2 * 5 : 0)],
  loopin: (t, p) => { const a = t * 1.5 - 1.2; return [p.flip * (70 - 60 * Math.sin(Math.min(a, 3.4))) , 105 - 40 * t + 28 * Math.sin(a * 1.1)]; },
};
function place(S, p, u, v, y, dt, faceMove) {
  const du = dt ? (u - p.u) / dt : 0, dv = dt ? (v - p.v) / dt : -50, dy = dt ? (y - p.y) / dt : 0, w = S.world(u, v), V = S.rail.v ?? S.rail.speed; p.u = u; p.v = v; p.x = w.x; p.y = y; p.z = w.z; const Y = S.rail.yaw, s = Math.sin(Y), c = Math.cos(Y), jump = Math.abs(du) > 400 || Math.abs(dv) > 600, a = jump ? 0 : du, b = jump ? -50 : dv; p.vx = s * (V + b) + c * a; p.vz = -c * (V + b) + s * a; p.vy = jump ? 0 : dy;
  const want = faceMove ? Y + Math.atan2(a, b) : Y + clamp(a / 160, -0.4, 0.4), e = wrap(want - p.yaw); p.yaw = dt ? wrap(p.yaw + e * damp(7, dt)) : want; p.roll = lerp(p.roll, clamp(e * 3, -1.2, 1.2) + clamp(a / 90, -0.6, 0.6), dt ? damp(5, dt) : 1);
}
export function railAI(S, p, dt) {
  if (p.wait > 0) { p.wait -= dt; p.v = 400; const o = S.world(300, 900); p.x = o.x; p.z = o.z; p.y = p.base; p.t = 0; p.inv = 0.2; return; }
  const q = PLANES[p.type], bomber = q.role === 'bomber', e = S.players.filter((l) => l.hp > 0).sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (p.path === 'ally') { place(S, p, p.u0 + Math.sin(S.t * 0.4 + p.i) * 5, p.v0 + Math.sin(S.t * 0.3 + p.i * 2) * 4, S.alt + (p.dy || 0), dt, false); return; }
  if (S.kind === 'gunner' || S.kind === 'bomb') { gunPass(S, p, dt, e); return; }
  const [u, v] = PATHS[p.path](p.t, p); let y = p.base; if (S.kind === 'iso') { const w = S.world(u, v); y = Math.max(surface(w.x, w.z) + 34, lerp(p.y, (e ? clamp(e.y + (p.seed - 0.5) * 50, 0, 400) : p.base), dt ? damp(0.7, dt) : 0)); } else y = S.alt;
  place(S, p, u, v, y, dt, !bomber && p.path !== 'rear' && p.path !== 'hold');
  if (p.t > 2 && (v < -98 || v > 135 || Math.abs(u) > 175) && p.t > 3.2) { p.gone = true; return; } p.cool -= dt;
  if (p.cool <= 0 && e && v < 92 && v > -40 && p.fire && Math.abs(u) < 120) {
    const k = S.diff.fire * p.fire; p.cool = (bomber ? 1.7 : 2.3) / k * (0.8 + S.r() * 0.5); const Y = S.kind === 'iso' ? clamp((e.y - p.y) / Math.max(30, dist(e, p)), -0.8, 0.8) : 0, a = Math.atan2(e.x - p.x, -(e.z - p.z)) + (S.r() - 0.5) * 0.24 / S.diff.aim, n = bomber ? 3 : 1; for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * 0.24; S.orb(p, Math.sin(b), Y, -Math.cos(b), 70 + 14 * S.diff.fire, 9); } S.emit('gun', { id: p.id, x: p.x, y: p.y, z: p.z, orb: true });
  }
}
/** Fighters attacking a bomber from astern: curved passes, seen from the turret. */
function gunPass(S, p, dt, e) {
  const D = 7.6 - S.diff.fire * 0.7, a = p.seed * 6.28 + (p.lap || 0) * 2.1, sd = Math.sin(a) > 0 ? 1 : -1; if (p.lap === undefined || p.pt >= 1) { p.lap = (p.lap ?? -1) + 1; p.pt = 0; const w = 260 + 300 * Math.abs(Math.sin(a)); p.B = [[sd * w, -880, 60 + 190 * Math.cos(a * 1.7)], [sd * (26 + 50 * Math.abs(Math.cos(a))), -120, 18 + 14 * Math.sin(a * 3)], [-sd * (330 + 90 * Math.cos(a)), -560, Math.sin(a * 2.3) > 0 ? 240 : -170]]; if (p.last3) p.B[0] = p.last3; p.last3 = p.B[2]; p.hold = dt ? S.r() * 1.5 : 0; }
  if (p.hold > 0) { p.hold -= dt; } else p.pt += dt / D; const t = clamp(p.pt, 0, 1), k = 1 - t, B = p.B, f = (i) => B[0][i] * k * k + 2 * B[1][i] * 1.35 * k * t + B[2][i] * t * t; const d = (i) => 2 * k * (B[1][i] * 1.35 - B[0][i]) + 2 * t * (B[2][i] - B[1][i] * 1.35);
  const w = S.world(f(0), f(1)), Y = S.rail.yaw, V = S.rail.v ?? S.rail.speed, y = S.alt + f(2), vu = d(0) / D, vv = V + d(1) / D, vy = d(2) / D, s = Math.sin(Y), c = Math.cos(Y); p.u = f(0); p.v = f(1); p.x = w.x; p.z = w.z; p.y = y; p.vx = s * vv + c * vu; p.vz = -c * vv + s * vu; p.vy = vy; const wy = Y + Math.atan2(vu, Math.max(20, vv)), er = wrap(wy - p.yaw); p.yaw = dt ? wrap(p.yaw + er * damp(4, dt)) : wy; p.pitch = clamp(Math.atan2(vy, Math.hypot(vv, vu)), -0.9, 0.9); p.roll = lerp(p.roll, clamp(er * 5 + vu / 150, -1.4, 1.4), dt ? damp(3, dt) : 1);
  if (!e || !dt) return; const tg = S.planes.filter((o) => o.side !== p.side && o.hp > 0), T = p.id % 3 && S.kind === 'gunner' ? e : tg[p.id % tg.length], dd = dist(p, T); p.cool -= dt; if (t > 0.12 && t < 0.52 && dd < 620 && p.cool <= 0) { p.burst = (p.burst || 0) + 1; p.cool = p.burst % 12 === 0 ? 0.8 / S.diff.fire : 0.09; const L = dd / 640, X = T.x + (T.vx - p.vx) * L - p.x, Yy = T.y + (T.vy - p.vy) * L - p.y, Z = T.z + (T.vz - p.vz) * L - p.z, m = Math.hypot(X, Yy, Z); S.shoot(p, X / m, Yy / m, Z / m, { dmg: PLANES[p.type].guns.dmg * S.dmgTo(p) * 0.5 * (p.fire || 1), spread: 0.024 / Math.max(0.4, S.diff.aim), x: p.x + (p.burst % 2 ? 4 : -4) }); if (p.burst % 2) S.emit('gun', { id: p.id, x: p.x, y: p.y, z: p.z }); }
}

export function bossAI(S, p, dt) {
  const f = p.hp / p.max, ph = f > 0.66 ? 1 : f > 0.33 ? 2 : 3; if (ph !== p.phase) { p.phase = ph; p.inv = 1.2; S.emit('phase', { phase: ph, name: p.boss }); if (S.kind === 'free') S.spawn({ type: PLANES[p.type].role === 'bomber' ? 'bf109' : p.type, n: ph, from: [S.r() * 360, 1700], near: true, role: 'fight' }); }
  if (S.kind === 'free') { if (PLANES[p.type].role === 'bomber') { const m = S.m.place, a = S.t * 0.09; steer(p, m[0] + Math.sin(a) * 1700 - p.x, S.alt + 80 - p.y, m[1] - Math.cos(a) * 1700 - p.z, dt, PLANES[p.type].speed * (0.95 + 0.1 * ph), 0.5); return; } p.skill = S.diff.aim * (1 + 0.15 * ph); p.dash = (p.dash || 5) - dt; if (p.dash <= 0) { p.dash = 7 - ph; if (p.hitT > 0 || S.r() < 0.5) { p.inv = 0.7; p.evade = 0.9; p.ev = [S.r() < 0.5 ? -1 : 1, 0.5]; S.emit('trick', { id: p.id }); } } dogfight(S, p, dt, 1 + 0.25 * ph); return; }
  if (S.kind === 'gunner') { p.seed = (p.seed + dt * 0.01) % 1; gunPass(S, p, dt, S.players.find((l) => l.hp > 0)); return; }
  // scrolling bosses: sweep, charge and fire patterns
  const t = p.t, k = S.diff.fire, enter = clamp(t / 3, 0, 1), ch = ph > 1 && t % 11 > 8.4 ? Math.sin((t % 11 - 8.4) / 2.6 * Math.PI) : 0, u = Math.sin(t * (0.45 + 0.12 * ph)) * 64, v = lerp(150, 38, enter * (2 - enter)) - ch * 62, e = S.players.find((l) => l.hp > 0); place(S, p, u, v, S.kind === 'iso' ? Math.max(surface(p.x, p.z) + 60, e ? lerp(p.y, e.y, damp(0.8, dt)) : p.y) : S.alt, dt, false); p.cool -= dt; if (t < 3) { p.inv = 0.1; return; } if (p.cool > 0 || !e) return;
  p.pat = (p.pat || 0) + 1; const aim = Math.atan2(e.x - p.x, -(e.z - p.z)), m = Math.floor(p.pat / 7) % 3, Y = S.kind === 'iso' ? clamp((e.y - p.y) / 90, -0.5, 0.5) : 0, B = (a, s) => S.orb(p, Math.sin(a), Y, -Math.cos(a), s, 10);
  if (m === 0) { const n = 3 + ph * 2; for (let i = 0; i < n; i++) B(aim + (i - (n - 1) / 2) * 0.2, 74); p.cool = 0.95 / k; } else if (m === 1) { for (let i = 0; i < 1 + ph; i++) B(p.pat * 0.47 + i * 6.283 / (1 + ph), 58); p.cool = 0.2 / k; } else { B(aim + (S.r() - 0.5) * 0.16, 104); p.cool = 0.24 / k; } S.emit('gun', { id: p.id, x: p.x, y: p.y, z: p.z, orb: true });
  if (p.pat % 46 === 0) S.spawnRail({ type: p.side === 'raf' ? 'hurricane' : 'bf109', n: 2 + ph, path: 'hook', flip: p.pat % 92 === 0, drop: S.r() < 0.5 ? 'repair' : 'guns' }, p.side, 2 + ph);
}

/** Demo pilot: produces the inputs a person would give. */
export function autopilot(S, i) {
  const p = S.players[i], o = { x: 0, y: 0, fire: false, alt: false }; if (!p || p.hp <= 0) return o;
  if (S.kind === 'free') {
    let e = pick(S, p); if (e && S.m.goal?.targets) { /* fighters first */ } const g = S.ground.filter((q) => q.hp > 0 && q.side !== p.side && q.target); if (!e && g.length) e = { ...g[0], y: g[0].y + 40, vx: 0, vy: 0, vz: 0 }; if (!e) return o;
    const d = dist(p, e), t = d / 640, X = e.x + (e.vx - p.vx) * t - p.x, Y = e.y + (e.vy - p.vy) * t - p.y, Z = e.z + (e.vz - p.vz) * t - p.z, wy = wrap(Math.atan2(X, -Z) - p.yaw), wp = Math.atan2(Y, Math.hypot(X, Z)) - p.pitch; o.x = clamp(wy * 2.6, -1, 1); o.y = clamp(wp * 3, -1, 1); o.fire = Math.abs(wy) < 0.07 && Math.abs(wp) < 0.07 && d < 600; o.boost = d > 900 && p.heat < 0.6; if (d < 110) { o.y = 1; o.x = p.id % 2 ? 0.6 : -0.6; o.brake = true; } if (p.y < surface(p.x + p.vx * 2, p.z + p.vz * 2) + 80) o.y = 1; o.trick = p.hurt > 0.3 && S.r() < 0.05; o.alt = PLANES[p.type].bombs ? e.ground && d < 420 : p.special > 1 && S.enemies() > 5 && d < 600; return o;
  }
  if (S.kind === 'gunner') { let e = null, bd = 1e9; for (const q of S.foes(p.side)) { const l = S.local(q.x, q.z), d = dist(p, q); if (l.v < -20 && d < bd) { bd = d; e = q; } } if (!e) return o; const T = bd / 640, X = e.x + (e.vx - p.vx) * T - p.x, Y = e.y + (e.vy - p.vy) * T - p.y - 4.6, Z = e.z + (e.vz - p.vz) * T - p.z, a = wrap(Math.atan2(X, -Z) - S.rail.yaw - Math.PI) - (p.gy || 0), b = Math.atan2(Y, Math.hypot(X, Z)) - (p.gp || 0); o.x = clamp(a * 5, -1, 1); o.y = clamp(b * 5, -1, 1); o.fire = Math.abs(a) < 0.08 && Math.abs(b) < 0.08 && bd < 700; return o; }
  if (S.kind === 'bomb') { const im = (S.rail.v ?? 74) * 3.4; let best = null, bs = 1e9; for (const g of S.ground) if (g.hp > 0 && g.target) { const l = S.local(g.x, g.z); if (l.v > im - 30 && l.v < bs) { bs = l.v; best = l; } } if (best) { o.x = clamp((best.u - p.u) / 20, -1, 1); o.fire = Math.abs(best.v - im) < 26 && Math.abs(best.u - p.u) < 24; } return o; }
  // scroll and iso: dodge shells, line up with enemies
  let fx = 0, fy = 0; for (const b of S.bullets) { if (b.team === p.side) continue; const l = S.local(b.x + (b.vx - p.vx) * 0.25, b.z + (b.vz - p.vz) * 0.25), X = p.u - l.u, V = p.v - l.v, d = Math.hypot(X, V); if (d < 38) { fx += X / d * (38 - d) / 12; fy += V / d * (38 - d) / 12; } }
  let e = null, bs = 1e9; for (const q of [...S.planes, ...S.ground]) { if (q.side === p.side || q.hp <= 0 || q.max > 1e8 || (q.ground && S.kind === 'scroll' && !q.boss && !PLANES[p.type].bombs)) continue; const l = S.local(q.x, q.z); if (l.v < p.v + 12 || l.v > 130 || Math.abs(l.u) > 110) continue; const s = Math.abs(l.u - p.u) + l.v * 0.3 + (q.ground && !q.boss ? 30 : 0); if (s < bs) { bs = s; e = { ...l, y: q.y, q }; } if (q.ground && Math.abs(l.u - p.u) < 14 && l.v - p.v > 20 && l.v - p.v < 110) o.alt = true; if (!q.ground && Math.hypot(l.u - p.u, l.v - p.v) < 42) { fx += (p.u - l.u) / 20; fy -= 1; } }
  for (const q of S.pickups) if (q.v > -60) { fx += clamp((q.u - p.u) / 30, -1, 1); if (S.kind === 'scroll') fy += clamp((q.v - p.v) / 30, -0.8, 0.8); }
  if (e) fx += clamp((e.u - p.u) / 16, -1, 1); fx -= p.u / 240; if (S.kind === 'scroll') fy += clamp((-34 - p.v) / 40, -0.6, 0.6); else { const h = e?.q.ground ? 55 : e ? e.y - surface(p.x, p.z) : 80; fy = clamp((h - (p.h ?? 80)) / 18, -1, 1); } o.x = clamp(fx, -1, 1); o.y = clamp(fy, -1, 1); o.fire = !!e; if (!PLANES[p.type].bombs) o.alt = S.boss ? p.special > 1 && S.r() < 0.004 : p.hp < p.max * 0.3 && S.r() < 0.01; return o;
}
