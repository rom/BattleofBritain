// Online co-op without a network: a host simulation, a guest that only sees
// snapshots (as JSON), and commands going the other way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DT, Sim } from '../web/js/sim/sim.js';
import { autopilot } from '../web/js/sim/ai.js';
import { MISSIONS, quickMission } from '../web/js/data/missions.js';
import { Guest, command, pack, packInput } from '../web/js/net.js';

const wire = (o) => { const s = JSON.stringify(o); wire.max = Math.max(wire.max || 0, s.length); wire.sum = (wire.sum || 0) + s.length; wire.n = (wire.n || 0) + 1; return JSON.parse(s); };
function run(mission, secs, delay = 5) {
  wire.max = wire.sum = wire.n = 0; const o = { mission, difficulty: 'normal', seed: 7, players: [{ plane: 'spitfire', name: 'A' }, { plane: 'spitfire', name: 'B' }], wing: 1, endless: !!mission.quick }; if (mission.plane) for (const p of o.players) p.plane = mission.plane; else if (mission.side === 'lw') for (const p of o.players) p.plane = 'bf109';
  const host = new Sim(o), guest = new Guest(o, 1); host.god = true; const down = [], up = []; let ev = [], cmd = {}, worst = 0, sum = 0, n = 0, evs = 0;
  for (let i = 0; i < secs * 60; i++) {
    host.step([autopilot(host, 0), cmd]); ev.push(...host.events); host.events.length = 0; cmd = { ...cmd, trick: false }; if (i % 4 === 0) { down.push([i + delay, wire(pack(host, ev))]); ev = []; } while (down[0]?.[0] <= i) guest.apply(down.shift()[1]); const g = autopilot(guest.sim, 1); guest.step(g, DT); evs += guest.sim.events.length; guest.sim.events.length = 0; if (i % 2 === 0) up.push([i + delay, wire(packInput(g))]); while (up[0]?.[0] <= i) cmd = command(up.shift()[1]);
    if (i > 120 && i % 10 === 0) { const a = host.players[1], b = guest.sim.players[1]; if (a.hp > 0 && b.hp > 0) { const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); worst = Math.max(worst, d); sum += d; n++; } }
  } return { host, guest: guest.sim, worst, mean: sum / Math.max(1, n), evs };
}
for (const id of ['r1', 'r2', 'r7', 'b2', 'b9', 'e4']) test('guest follows the host in ' + id, () => {
  const { host, guest, mean, worst, evs } = run(MISSIONS[id], 40); assert.equal(guest.score > 0 || host.score === 0, true); assert.ok(Math.abs(guest.t - host.t) < 0.3); assert.ok(mean < 60, `mean ${mean} worst ${worst}`); assert.ok(evs > 10); assert.equal(guest.state, host.state);
  const live = (s) => s.planes.filter((p) => p.hp > 0).length; assert.ok(Math.abs(live(host) - live(guest)) <= 3, `${live(host)} / ${live(guest)}`); assert.equal(guest.ground.length, host.ground.length); assert.ok(wire.max < 60000, 'largest message ' + wire.max); for (const p of guest.planes) assert.ok(Number.isFinite(p.x + p.y + p.z + p.yaw + p.roll));
});
test('quick games agree on both sides', () => { const m = quickMission({ kind: 'scroll', plane: 'spitfire', seed: 5 }); const { host, guest } = run(m, 25); assert.equal(guest.waveI, host.waveI); });
test('the end of a mission reaches the guest with its results', () => { const o = { mission: MISSIONS.r2, difficulty: 'easy', seed: 1, players: [{ plane: 'spitfire' }, { plane: 'spitfire' }] }, h = new Sim(o), g = new Guest(o, 1); h.finish('won'); g.apply(wire(pack(h, h.events))); assert.equal(g.sim.state, 'won'); assert.ok(g.sim.bonus.base > 0); assert.ok(g.sim.events.some((e) => e.type === 'end')); });
test('commands from the net are cleaned', () => { assert.deepEqual(command({ x: 9, y: NaN, f: 1, m: ['a', 9] }), { x: 1, y: 0, fire: true, alt: false, boost: false, brake: false, trick: false, aim: [0, 1.05] }); assert.equal(command(null).x, 0); });
