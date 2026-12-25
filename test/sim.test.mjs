import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, DT, axes } from '../web/js/sim/sim.js';
import { autopilot } from '../web/js/sim/ai.js';
import { MISSIONS, CAMPAIGNS, KINDS, quickMission, planesFor } from '../web/js/data/missions.js';
import { DIFF_IDS, PLANES } from '../web/js/data/planes.js';
import { height } from '../web/js/sim/world.js';

const planeOf = (m) => m.plane || (m.side === 'raf' ? 'spitfire' : 'bf109');
export function fly(m, o = {}, seconds = 420) {
  const s = new Sim({ mission: m, players: [{ plane: planeOf(m), upgrades: o.up }], difficulty: 'normal', seed: 3, ...o });
  if (o.god) s.god = true; const ev = {};
  for (let i = 0; i < seconds * 60 && s.state === 'play'; i++) {
    s.step([o.idle ? {} : autopilot(s, 0)]); for (const e of s.events) ev[e.type] = (ev[e.type] || 0) + 1; s.events.length = 0;
    if (i % 60 === 0) for (const p of s.planes) for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'hp', 'vx']) if (!Number.isFinite(p[k])) throw new Error(`${m.id}: ${p.type}.${k} is ${p[k]} at ${s.t}`);
  }
  s.ev = ev; return s;
}
const only = process.env.MISSION;
for (const m of Object.values(MISSIONS)) if (!only || only === m.id) test(`mission ${m.id} (${m.kind}) can be won by the demo pilot`, () => {
  const s = fly(m, { difficulty: 'supereasy', god: true });
  if (process.env.V) console.log(m.id, m.kind, s.state, s.why || '', 't', s.t.toFixed(0), 'score', s.score, JSON.stringify(s.stats), JSON.stringify(s.goal()), JSON.stringify(s.ev));
  assert.equal(s.state, 'won', `${m.id} ended ${s.state} ${s.why} after ${s.t.toFixed(0)} s ${JSON.stringify(s.goal())}`);
  assert.ok(s.score > 0 && s.t > 40);
});
test('ships float and ground targets stand on land', () => {
  for (const m of Object.values(MISSIONS)) { const s = new Sim({ mission: m, players: [{ plane: planeOf(m) }] }); for (const g of s.ground) { const h = height(g.x, g.z), sea = ['freighter', 'destroyer', 'eboat', 'cruiser'].includes(g.kind); if (sea) assert.ok(h < -2, `${m.id} ${g.kind} at ${g.x | 0},${g.z | 0} h ${h.toFixed(1)}`); else if (g.kind !== 'balloon') assert.ok(h > 2, `${m.id} ${g.kind} at ${g.x | 0},${g.z | 0} h ${h.toFixed(1)}`); } }
});
test('quick games of every kind are endless and end when the player is down', () => {
  for (const kind of KINDS) { const plane = planesFor(kind)[0], m = quickMission({ kind, plane, side: PLANES[plane].side, seed: 5 }); const s = fly(m, { endless: true, difficulty: 'insane', idle: true, players: [{ plane }] }, 400); assert.equal(s.state, 'lost', `${kind} still going after ${s.t}`); }
});
test('difficulty makes the game harder', () => { let last = Infinity; for (const d of ['supereasy', 'insane']) { const s = fly(MISSIONS.r2, { difficulty: d, idle: true }, 200); assert.ok(s.t <= last, `${d}: ${s.t} > ${last}`); last = s.t; } assert.equal(DIFF_IDS.length, 6); });
test('the same seed gives the same battle', () => { const a = fly(MISSIONS.r4, {}, 40), b = fly(MISSIONS.r4, {}, 40); assert.equal(a.score, b.score); assert.equal(a.planes[0].x, b.planes[0].x); });
test('campaigns refer to existing missions with a boss half-way and last', () => { for (const c of Object.values(CAMPAIGNS)) { assert.equal(c.missions.length, 10); for (const id of c.missions) assert.ok(MISSIONS[id], id); for (const id of [c.missions[4], c.missions[9]]) assert.ok(JSON.stringify(MISSIONS[id]).includes('"boss"'), id); } });
test('two players share the sky', () => { const s = new Sim({ mission: MISSIONS.r1, players: [{ plane: 'spitfire' }, { plane: 'hurricane' }] }); for (let i = 0; i < 600; i++) s.step([autopilot(s, 0), autopilot(s, 1)]); assert.equal(s.players.length, 2); assert.ok(Math.hypot(s.players[0].x - s.players[1].x, s.players[0].z - s.players[1].z) > 1); });
test('aircraft axes stay orthonormal', () => { const a = axes({ yaw: 1, pitch: 0.4, roll: 0.7 }), dot = (p, q) => p.x * q.x + p.y * q.y + p.z * q.z; assert.ok(Math.abs(dot(a.f, a.r)) < 1e-9 && Math.abs(dot(a.f, a.u)) < 1e-9 && Math.abs(dot(a.r, a.u)) < 1e-9); });
void DT;
