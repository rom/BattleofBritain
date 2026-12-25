// Online co-op. The host runs the simulation; guests send their commands and
// get snapshots. Between snapshots a guest moves everything on by itself and
// flies its own aircraft with the same flight model, so it answers at once.
import { clamp, damp, lerp, wrap } from './util.js';
import { Sim, axes } from './sim/sim.js';
import { PLANES } from './data/planes.js';

const r1 = (v) => Math.round((v || 0) * 10) / 10, r3 = (v) => Math.round((v || 0) * 1000) / 1000;
/** Connection to a room of the relay in the server. */
export class Room {
  constructor(ws, hello, on) { this.on = on; this.peers = new Map(); this.id = 0; this.host = 0; this.ws = ws; ws.onopen = () => ws.send(JSON.stringify(hello)); ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this.recv(m); }; ws.onclose = () => { clearInterval(this.ping); if (!this.over) { this.over = true; this.on('closed', this.reason || 'lost'); } }; this.ping = setInterval(() => { if (ws.readyState === 1) ws.send('{"t":"ping"}'); }, 20000); }
  recv(m) {
    if (m.t === 'room') { this.id = m.id; this.host = m.host; this.code = m.code; for (const p of m.peers || []) this.peers.set(p.id, p.name); this.on('room', m); } else if (m.t === 'peer') { this.peers.set(m.id, m.name); this.on('peer', m); } else if (m.t === 'left') { const name = this.peers.get(m.id); this.peers.delete(m.id); this.on('left', { id: m.id, name, host: m.id === this.host }); } else if (m.t === 'error') { this.reason = m.error; } else if (m.t === 'msg') this.on('msg', m.d, m.from);
  }
  get isHost() { return this.id === this.host; }
  send(d, to) { if (this.ws.readyState === 1 && this.ws.bufferedAmount < 200000) this.ws.send(JSON.stringify(to ? { t: 'msg', to, d } : { t: 'msg', d })); }
  close() { this.over = true; clearInterval(this.ping); try { this.ws.close(1000); } catch { /* closed already */ } }
}

const PL = ['lives', 'bombs', 'special', 'heat', 'gheat', 'power', 'h', 'respawn', 'gy', 'gp', 'push', 'maxBombs']; // extra numbers of player aircraft
const EV = new Set(['spark', 'impact', 'explode', 'bomb', 'ground', 'flak', 'aagun', 'scrape', 'pickup', 'bossdown', 'special', 'down', 'playerdown', 'respawn', 'lostally', 'score', 'wave', 'loop', 'boss', 'order', 'formation', 'drop', 'siren', 'end', 'hurt', 'gun', 'trick']);

/** Host side: what changed since the last call. events: collected since then. */
export function pack(sim, events) {
  const rl = sim.rail, planes = sim.planes.map((p) => { const f = (p.hp > 0 ? 0 : 1) | (p.blown ? 2 : 0) | (p.boosting ? 4 : 0) | (p.over ? 8 : 0) | (p.jam ? 16 : 0) | (p.protect ? 32 : 0) | (p.wait > 0 ? 64 : 0) | (p.firing ? 128 : 0) | (p.out ? 256 : 0); const a = [p.id, p.type, p.side === 'raf' ? 0 : 1, r1(p.x), r1(p.y), r1(p.z), r3(p.yaw), r3(p.pitch), r3(p.roll), r1(p.vx), r1(p.vy), r1(p.vz), r1(p.hp), r1(p.max), f, r3(p.inv > 0 ? p.inv : 0), p.boss || 0, p.big || 1, p.gun || 0]; if (p.player !== undefined) a.push(p.player, r1(p.u), r1(p.v), ...PL.map((k) => r3(p[k]))); return a; });
  const nb = []; for (const b of sim.bullets) if (!b.sent) { b.sent = true; nb.push([r1(b.x), r1(b.y), r1(b.z), Math.round(b.vx), Math.round(b.vy), Math.round(b.vz), r3(b.life), (b.side ? 1 : 0) | (b.big ? 2 : 0) | (b.orb ? 4 : 0)]); }
  const id = (o) => (o.nid ??= (sim.nid = (sim.nid || 0) + 1)); sim.packs = (sim.packs || 0) + 1; const full = sim.packs % 10 === 1 || sim.ground.length !== sim.packG; sim.packG = sim.ground.length;
  return { k: 's', t: r3(sim.t), st: sim.state, w: sim.why, sc: sim.score, cb: [sim.combo, r1(sim.comboT)], rl: [r1(rl.x), r1(rl.z), r3(rl.yaw), r1(rl.v), r1(rl.s), r1(rl.boost)], wv: [sim.waveI, sim.loop, sim.bombed, sim.home || 0], sh: r3(sim.shake), of: [sim.order, sim.form], bs: sim.boss?.id || 0, p: planes, b: nb,
    bo: sim.bombs.map((b) => [id(b), r1(b.x), r1(b.y), r1(b.z), r1(b.vx), r1(b.vy), r1(b.vz), r1(b.g)]), c: sim.chutes.map((c) => [c.id, r1(c.x), r1(c.y), r1(c.z), r1(c.vx), r1(c.vy), r1(c.vz), r1(c.t)]), pk: sim.pickups.map((q) => [q.id, q.kind, r1(q.x), r1(q.y), r1(q.z), r1(q.u), r1(q.v)]),
    g: (full ? sim.ground : sim.ground.filter((g) => g.hp !== g.phs)).map((g) => { g.phs = g.hp; return [g.id, g.kind, g.side === 'raf' ? 0 : 1, r1(g.x), r1(g.y), r1(g.z), r3(g.yaw), r1(g.hp), r1(g.max), r1(g.r), g.h, g.scale, (g.target ? 1 : 0) | (g.protect ? 2 : 0), g.boss || 0, g.sp]; }), gf: full,
    e: events.filter((e) => EV.has(e.type) && (e.type !== 'gun' || e.player !== undefined)).slice(-60).map((e) => { const o = {}; for (const k of Object.keys(e)) o[k] = typeof e[k] === 'number' ? r1(e[k]) : e[k]; return o; }), ...(sim.state !== 'play' ? { end: { stats: sim.stats, bonus: sim.bonus } } : {}) };
}

/** Guest side: a simulation that follows the host. */
export class Guest {
  constructor(o, me) { const s = this.sim = new Sim(o); s.events.length = 0; this.me = me; s.planes = s.planes.filter((p) => p.player !== undefined); s.ground = []; s.boss = null; this.byId = new Map(); s.players.forEach((p) => { p.nid = -1 - p.player; }); this.got = 0; }
  apply(m) {
    const s = this.sim; if (m.t < this.got) return; this.got = m.t; s.t = m.t; s.state = m.st; s.why = m.w; s.score = m.sc; [s.combo, s.comboT] = m.cb; const [x, z, yaw, v, S, boost] = m.rl, R = s.rail; if (Math.hypot(R.x - x, R.z - z) > 60) { R.x = x; R.z = z; } else { R.x = lerp(R.x, x, 0.25); R.z = lerp(R.z, z, 0.25); } R.yaw = yaw; R.v = v; R.s = S; R.boost = boost; [s.waveI, s.loop, s.bombed, s.home] = m.wv; s.shake = Math.max(s.shake, m.sh); [s.order, s.form] = m.of;
    const seen = new Set(); for (const a of m.p) {
      const [id, type, side, x, y, z, yaw, pitch, roll, vx, vy, vz, hp, max, f, inv, boss, big, gun, pl, u, w] = a; seen.add(id); let p = pl !== undefined ? s.players[pl] : this.byId.get(id); const fresh = !p || p.id !== id; if (!p) { p = { id, tw: [], trick: 0, u: 0, v: 0, t: 0 }; s.planes.push(p); } p.id = id; this.byId.set(id, p); const dead = !!(f & 1), was = p.hp > 0;
      Object.assign(p, { type, side: side ? 'lw' : 'raf', max, inv, boss: boss || undefined, big, blown: !!(f & 2), boosting: !!(f & 4), over: !!(f & 8), jam: !!(f & 16), protect: !!(f & 32), wait: f & 64 ? 1 : 0, firing: !!(f & 128), out: !!(f & 256), gun }); if (hp < p.hp && pl === this.me) p.hurt = 0.35; p.hp = dead ? Math.min(0, hp) : hp;
      if (pl !== undefined) { PL.forEach((k, i) => { if (pl === this.me && ['gy', 'gp', 'h', 'push'].includes(k) && was && !dead) return; p[k] = a[22 + i]; }); }
      if (pl === this.me && !dead && was && !fresh) { p.err = { x: x + vx * 0.06 - p.x, y: y - p.y, z: z + vz * 0.06 - p.z, yaw: wrap(yaw - p.yaw), pitch: pitch - p.pitch, u: u - p.u, v: w - p.v }; if (Math.hypot(p.err.x, p.err.y, p.err.z) > 130) { Object.assign(p, { x, y, z, yaw, pitch, roll, u, v: w }); p.err = null; } continue; }
      p.vx = vx; p.vy = vy; p.vz = vz; if (u !== undefined) { p.u = u; p.v = w; } p.speed = Math.hypot(vx, vy, vz); if (fresh || dead !== !was || Math.hypot(p.x - x, p.y - y, p.z - z) > 90) Object.assign(p, { x, y, z, yaw, pitch, roll, to: null }); else p.to = { x, y, z, yaw, pitch, roll };
    }
    s.planes = s.planes.filter((p) => seen.has(p.id) || p.player !== undefined); for (const id of this.byId.keys()) if (!seen.has(id)) this.byId.delete(id); s.boss = null;
    for (const [x, y, z, vx, vy, vz, life, f] of m.b) s.bullets.push({ x, y, z, vx, vy, vz, life, side: f & 1, big: f & 2, orb: f & 4, age: 0 });
    const keep = (list, src, make, set) => { const old = new Map(list.map((o) => [o.nid, o])); return src.map((a) => { const o = old.get(a[0]) || make(a); set(o, a); return o; }); };
    s.bombs = keep(s.bombs, m.bo, (a) => ({ nid: a[0] }), (o, a) => { [, o.x, o.y, o.z, o.vx, o.vy, o.vz, o.g] = a; }); s.chutes = keep(s.chutes, m.c, (a) => ({ nid: a[0], id: a[0] }), (o, a) => { [, o.x, o.y, o.z, o.vx, o.vy, o.vz, o.t] = a; }); s.pickups = keep(s.pickups, m.pk, (a) => ({ nid: a[0], id: a[0], kind: a[1] }), (o, a) => { [, , o.x, o.y, o.z, o.u, o.v] = a; });
    const G = new Map(s.ground.map((g) => [g.id, g])); for (const [id, kind, side, x, y, z, yaw, hp, max, r, h, scale, f, boss, sp] of m.g) { let g = G.get(id); if (!g) { g = { id, t: 0 }; s.ground.push(g); } Object.assign(g, { kind, side: side ? 'lw' : 'raf', x, y, z, yaw, hp, max, r, h, scale, target: !!(f & 1), protect: !!(f & 2), boss: boss || undefined, sp }); }
    if (m.bs) s.boss = this.byId.get(m.bs) || s.ground.find((g) => g.id === m.bs) || null; if (m.end) { s.stats = m.end.stats; s.bonus = m.end.bonus; }
    for (const e of m.e) { if (e.type === 'spark' || e.type === 'impact') this.eat(e); s.events.push(e); }
  }
  /** A bullet that has struck something disappears here as well. */
  eat(e) { const B = this.sim.bullets; let b = -1, d = 26; B.forEach((q, i) => { const l = Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z); if (l < d) { d = l; b = i; } }); if (b >= 0) B.splice(b, 1); }
  step(input, dt) {
    const s = this.sim, R = s.rail; s.t += dt; s.shake = Math.max(0, s.shake - dt * 1.4); s.comboT = Math.max(0, s.comboT - dt); if (s.state !== 'play') s.endT += dt; if (s.railed) { const V = R.v || R.speed; R.x += Math.sin(R.yaw) * V * dt; R.z -= Math.cos(R.yaw) * V * dt; R.s += V * dt; }
    for (const p of s.planes) {
      if (p.player === this.me && p.hp > 0) { const n = s.events.length; s.flyPlayer(p, input, dt); s.events.length = n; const e = p.err; if (e) { const k = damp(5, dt); if (s.railed) { p.u += e.u * k; p.v += e.v * k; e.u *= 1 - k; e.v *= 1 - k; } else { for (const a of ['x', 'y', 'z']) { p[a] += e[a] * k; e[a] *= 1 - k; } if (!(p.trick > 0)) { const q = damp(1.6, dt); p.yaw = wrap(p.yaw + e.yaw * q); p.pitch += e.pitch * q; e.yaw *= 1 - q; e.pitch *= 1 - q; } } } continue; }
      p.t += dt; p.hurt = Math.max(0, (p.hurt || 0) - dt); if (p.respawn > 0) p.respawn -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const o = p.to; if (o) { o.x += p.vx * dt; o.y += p.vy * dt; o.z += p.vz * dt; const k = damp(9, dt); p.x = lerp(p.x, o.x, k); p.y = lerp(p.y, o.y, k); p.z = lerp(p.z, o.z, k); p.yaw = wrap(p.yaw + wrap(o.yaw - p.yaw) * k); p.pitch = lerp(p.pitch, o.pitch, k); p.roll += wrap(o.roll - p.roll) * k; }
    }
    s.bullets = s.bullets.filter((b) => { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.age += dt; if (!s.railed) b.vy -= 5.9 * dt; return (b.life -= dt) > 0; }); for (const b of s.bombs) { b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; } for (const c of s.chutes) { c.t += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; } for (const g of s.ground) { g.t += dt; if (g.hp <= 0) g.sink = (g.sink || 0) + dt; else if (g.sp) { g.x += Math.sin(g.yaw) * g.sp * dt; g.z -= Math.cos(g.yaw) * g.sp * dt; } } for (const q of s.pickups) { q.x += Math.sin(R.yaw) * (R.v || 0) * dt; q.z -= Math.cos(R.yaw) * (R.v || 0) * dt; }
  }
}
/** Cleans a command that came over the net. */
export function command(d) { const n = (v, a = 1) => (Number.isFinite(v) ? clamp(v, -a, a) : 0), o = { x: n(d?.x), y: n(d?.y), fire: !!d?.f, alt: !!d?.a, boost: !!d?.b, brake: !!d?.r, trick: !!d?.t }; if (Array.isArray(d?.m)) o.aim = [n(d.m[0], 1.35), n(d.m[1], 1.05)]; return o; }
export const packInput = (i) => ({ k: 'i', x: r3(i.x), y: r3(i.y), f: i.fire ? 1 : 0, a: i.alt ? 1 : 0, b: i.boost ? 1 : 0, r: i.brake ? 1 : 0, t: i.trick ? 1 : 0, ...(i.aim ? { m: i.aim.map(r3) } : {}) });
export { PLANES, axes };
