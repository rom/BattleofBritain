// Draws the simulation: aircraft, ships and buildings, tracers and effects,
// and the cameras of every kind of scene (chase, cockpit, vertical and
// isometric scrolling, gun turret, bomb sight).
import * as T from '../vendor/three.min.js';
import { TAU, clamp, damp, lerp, rng, smooth, wrap } from '../util.js';
import { PLANES, SCALE } from '../data/planes.js';
import { surface } from '../sim/world.js';
import { makeAircraft, bombGeometry } from './aircraft.js';
import { Sky } from './sky.js';
import { Land } from './land.js';
import { Countryside, MODELS, buildStatic, sceneryMaterials } from './scenery.js';
import { FX } from './fx.js';
import { Cockpit, GunPost } from './cockpit.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const NAMES = { greif: 'BG', falkenried: '1', bulldog: 'BD', kestrel: 'KA' };
const zero = new T.Matrix4().makeScale(0, 0, 0);

function chuteMesh() {
  const g = new T.SphereGeometry(4.2, 20, 8, 0, TAU, 0, Math.PI * 0.45), p = g.attributes.position; g.scale(1, 0.8, 1); void p; const root = new T.Group(); const top = new T.Mesh(g, new T.MeshStandardMaterial({ color: 0xf1ead6, roughness: 0.9, side: T.DoubleSide })); top.position.y = 5.4; root.add(top);
  const l = []; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; l.push(Math.cos(a) * 4.1, 6, Math.sin(a) * 4.1, 0, 0.6, 0); } const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(l, 3)); root.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0xd8d2c0 })));
  const m = new T.MeshStandardMaterial({ color: 0x4b4436, roughness: 0.9 }), b = new T.Mesh(new T.CapsuleGeometry(0.32, 0.8, 4, 8), m); b.position.y = -0.1; root.add(b); const h = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), new T.MeshStandardMaterial({ color: 0x5b3d26 })); h.position.y = 0.85; root.add(h); for (const s of [-1, 1]) { const q = new T.Mesh(new T.CapsuleGeometry(0.14, 0.7, 3, 6), m); q.position.set(s * 0.18, -1.1, 0.05); root.add(q); } root.scale.setScalar(1.7); return root;
}
function medal(kind) { // floating supply token
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), col = { repair: '#3f8f4d', guns: '#c0482c', special: '#2d62a8' }[kind]; g.fillStyle = '#f4ead0'; g.beginPath(); g.arc(128, 128, 124, 0, TAU); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(128, 128, 104, 0, TAU); g.fill(); g.fillStyle = g.strokeStyle = '#fff7e0'; g.lineWidth = 22; g.lineCap = 'round';
  if (kind === 'repair') { g.fillRect(108, 58, 40, 140); g.fillRect(58, 108, 140, 40); } else if (kind === 'guns') { for (const x of [88, 128, 168]) { g.beginPath(); g.moveTo(x - 13, 190); g.lineTo(x - 13, 110); g.quadraticCurveTo(x, 50, x + 13, 110); g.lineTo(x + 13, 190); g.fill(); } } else { g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, r = i % 2 ? 32 : 78; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.fill(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const m = new T.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.75, roughness: 0.4 }); const o = new T.Mesh(new T.CylinderGeometry(6.4, 6.4, 1.5, 36), [new T.MeshStandardMaterial({ color: 0xd8b45a, metalness: 0.8, roughness: 0.3, emissive: 0x6a4a10 }), m, m]); return o;
}
function silhouette() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.filter = 'blur(2px)'; g.fillStyle = '#000'; g.beginPath(); g.ellipse(64, 66, 7, 50, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(64, 54, 58, 11, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(64, 108, 22, 6, 0, 0, TAU); g.fill(); return new T.CanvasTexture(c); }

export class Stage {
  constructor(engine) {
    this.e = engine; this.scene = new T.Scene(); const q = this.q = engine.q; this.sky = new Sky(this.scene, engine.r, q); this.land = new Land(this.scene, q); this.stat = buildStatic(this.scene, q, { makeAircraft }); this.trees = new Countryside(this.scene, q); this.fx = new FX(this.scene, q);
    this.group = new T.Group(); this.scene.add(this.group); this.pool = new Map(); this.planes = new Map(); this.ground = new Map(); this.chutes = new Map(); this.bombs = new Map(); this.pick = new Map(); this.freeChutes = [];
    this.cams = [0, 1, 2, 3].map(() => ({ cam: new T.PerspectiveCamera(60, 1, 0.8, 60000), pos: V(0, 0, 0), look: V(0, 0, 0), up: V(0, 1, 0), init: false, shake: 0, fov: 60 }));
    this.orbs = new T.InstancedMesh(new T.IcosahedronGeometry(1.9, 2), new T.MeshBasicMaterial({ color: 0xffffff, fog: false }), 420); this.orbs.frustumCulled = false; this.orbs.setColorAt(0, new T.Color(1, 1, 1)); this.scene.add(this.orbs); this.orbs.count = 0;
    this.rim = new T.InstancedMesh(new T.IcosahedronGeometry(2.7, 2), new T.MeshBasicMaterial({ color: 0x1a0805, side: T.BackSide, fog: false }), 420); this.rim.frustumCulled = false; this.scene.add(this.rim); this.rim.count = 0;
    this.shad = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: silhouette(), transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 90); this.shad.frustumCulled = false; this.shad.renderOrder = 1; this.scene.add(this.shad); this.shad.count = 0;
    this.time = 0; this.M = new T.Matrix4(); this.Q = new T.Quaternion(); this.E = new T.Euler(0, 0, 0, 'YXZ'); this.view = 'chase'; this.look = [0, 0]; this.slow = 1; this.nightGlow = [];
  }
  setSky(name, o) { const k = JSON.stringify([name, o]); if (k === this.skyKey) return; this.skyKey = k; this.sky.set(name, o); this.land.setSky(this.sky.p); this.fx.setSky(this.sky.p); this.e.final.uniforms.expo.value = this.sky.p.expo; }
  /** Prepares terrain, sky and models for a mission. */
  load(sim) {
    this.clear(); const m = sim.m; this.setSky(m.sky, { clouds: m.clouds ?? 0.5, base: m.base ?? (m.kind === 'free' ? Math.max(1050, (m.alt || 500) + 420) : 1150), seed: m.place[0] | 0 }); this.sky.setShadowBox(m.kind === 'free' ? 60 : m.kind === 'iso' ? 170 : 70);
    const p = sim.players[0]; this.land.prepare(V(p.x, p.y, p.z)); this.sim = sim; this.kind = m.kind; for (const c of this.cams) c.init = false;
    for (const t of new Set([...sim.planes.map((q) => q.type), ...(m.waves || []).flatMap((w) => w.list.map((l) => l.type))])) this.release(this.acquire(t, {})); this.sync(sim, 0);
  }
  clear() { for (const [, a] of this.planes) this.release(a); this.planes.clear(); for (const map of [this.ground, this.bombs, this.pick]) { for (const [, o] of map) this.group.remove(o.root || o); map.clear(); } for (const [, c] of this.chutes) { c.visible = false; this.freeChutes.push(c); } this.chutes.clear(); this.fx.life.fill(0); this.fx.tracers([]); this.orbs.count = this.rim.count = this.shad.count = 0; this.sim = null; }
  acquire(type, p) {
    const boss = p.boss ? p.boss : '', key = type + boss, l = this.pool.get(key) || []; this.pool.set(key, l); let a = l.pop(); if (!a) { a = makeAircraft(type, { seed: this.pool.size + l.length, boss: !!boss, code: NAMES[boss], yellowNose: type === 'bf109', lodDistance: 230 }); a.key = key; this.group.add(a.root); a.root.rotation.order = 'YXZ'; } a.root.visible = true; a.root.scale.setScalar(SCALE * (p.big || 1)); a.damage(0); a.dmg = 0; a.sm = 0; return a;
  }
  release(a) { a.root.visible = false; this.pool.get(a.key).push(a); }
  model(g) {
    const kind = { cruiser: 'destroyer', receiver: 'receiver' }[g.kind] || g.kind; if (g.kind === 'parked') { const a = makeAircraft(g.side === 'raf' ? 'hurricane' : 'bf109', { gear: true, lod: 1 }); a.spin(0, 0); const r = new T.Group(); a.root.position.y = a.gearHeight * 1.5; a.root.rotation.x = 0.16; a.root.scale.setScalar(1.5); r.add(a.root); return r; }
    const m = new T.Mesh((MODELS[kind] || MODELS.hut)(), (['radar', 'destroyer', 'railgun', 'loco'].includes(kind) ? sceneryMaterials.metal : sceneryMaterials.std).clone()); m.castShadow = m.receiveShadow = true; const s = (g.kind === 'cruiser' ? 1.75 : ['truck', 'flak', 'hut', 'fuel', 'eboat', 'loco', 'wagon', 'tower'].includes(g.kind) ? 1.45 : 1) * (g.scale || 1); m.scale.setScalar(s); m.userData.s = s; return m;
  }
  orient(o, p, ex = 0) { o.position.set(p.x + p.vx * ex, p.y + p.vy * ex, p.z + p.vz * ex); this.E.set(p.pitch, -p.yaw, -p.roll); o.quaternion.setFromEuler(this.E); }

  /** Brings the models in line with the simulation. ex: seconds ahead of the last step. */
  sync(sim, dt, ex = 0) {
    const fx = this.fx, seen = new Set(), t = this.time += dt, R = Math.random;
    for (const p of sim.planes) {
      if (p.blown && p.player !== undefined) { const a = this.planes.get(p.id); if (a) a.root.visible = false; seen.add(p.id); continue; }
      let a = this.planes.get(p.id); if (!a) { a = this.acquire(p.type, p); this.planes.set(p.id, a); } seen.add(p.id); this.orient(a.root, p, ex); a.root.visible = !(this.hide === p.id) && !(p.wait > 0) && !(p.player !== undefined && p.inv > 0.5 && p.trick <= 0 && Math.sin(t * 24) < -0.4); a.spin(dt, p.hp <= 0 ? 0.3 : 0.9);
      const f = clamp(1 - p.hp / p.max, 0, 1); if (Math.abs(f - a.dmg) > 0.05) { a.dmg = f; a.damage(f); }
      if (!dt || !a.root.visible) continue; a.sm -= dt; const big = PLANES[p.type].size[0] > 7 ? 1.7 : 1, bx = p.x - Math.sin(p.yaw) * 6, bz = p.z + Math.cos(p.yaw) * 6;
      if (p.hp <= 0) { if (a.sm <= 0) { a.sm = 0.03; fx.flame(p.x + (R() - 0.5) * 3, p.y + 0.5, p.z + (R() - 0.5) * 3, p.vx * 0.72, p.vy * 0.72, p.vz * 0.72, 2.6 * big, 0.42); fx.smoke(bx, p.y + 1, bz, p.vx * 0.3, p.vy * 0.3, p.vz * 0.3, 0.95, 1.8 * big, 3); } } else if (f > 0.4) { if (a.sm <= 0) { a.sm = 0.07 - f * 0.03; fx.smoke(bx, p.y + 0.6, bz, p.vx * 0.45, p.vy * 0.45, p.vz * 0.45, f > 0.7 ? 0.8 : 0.35, big * (0.5 + f * 0.7), 1.7); if (f > 0.75) fx.flame(p.x, p.y + 0.6, p.z, p.vx * 0.9, p.vy * 0.9, p.vz * 0.9, 1.1 * big, 0.2); } }
      if (sim.kind === 'free' && p.hp > 0 && (Math.abs(p.roll) > 0.95 || p.trick > 0 || p.boosting) && R() < dt * 50) { const w = PLANES[p.type].size[0] * SCALE * 0.94, c = Math.cos(p.yaw) * Math.cos(p.roll), s = Math.sin(p.yaw) * Math.cos(p.roll), y = -Math.sin(p.roll); for (const k of [-1, 1]) fx.emit(0, p.x + c * w * k, p.y + y * w * k, p.z + s * w * k, p.vx * 0.05, 0, p.vz * 0.05, 0.8, 0.3, 0.7, 0.95, 0.97, 1, 0.3, 1); }
      if (p.boosting && R() < dt * 40) for (const k of [-1, 1]) fx.glow(p.x + Math.cos(p.yaw) * k * 1.6 + Math.sin(p.yaw) * 5, p.y + 0.6, p.z + Math.sin(p.yaw) * k * 1.6 - Math.cos(p.yaw) * 5, 0.8, 5, 2.4, 0.9, 0.04);
    }
    for (const [id, a] of this.planes) if (!seen.has(id)) { this.release(a); this.planes.delete(id); }
    for (const g of sim.ground) {
      let m = this.ground.get(g.id); if (!m) { m = this.model(g); this.group.add(m); this.ground.set(g.id, m); m.rotation.order = 'YXZ'; } const ship = ['freighter', 'destroyer', 'eboat', 'cruiser'].includes(g.kind); m.position.set(g.x, g.y - (ship ? 0 : 0.3) + (ship ? Math.sin(t * 0.8 + g.id) * 0.4 : g.kind === 'balloon' ? Math.sin(t * 0.6 + g.id) * 3 : 0), g.z); m.rotation.set(ship ? Math.sin(t * 0.7 + g.id) * 0.012 : 0, -g.yaw, ship ? Math.sin(t * 0.6 + g.id) * 0.03 : 0);
      if (g.hp <= 0) { if (!m.userData.dead) { m.userData.dead = true; m.material?.color?.setHex(0x3a332c); if (!ship) m.scale.y *= g.kind === 'balloon' ? 0 : 0.4; } if (ship) { const k = Math.min(g.sink || 0, 40); m.position.y -= k * 0.55; m.rotation.x += Math.min(k * 0.012, 0.35); m.rotation.z += k * 0.008; if (k > 34) m.visible = false; } g.burn = (g.burn || 0) + dt; if (dt && g.burn < 40 && g.kind !== 'balloon' && R() < dt * 16) { const s = g.r * 0.4; fx.smoke(g.x + (R() - 0.5) * s, g.y + 4 + R() * 4, g.z + (R() - 0.5) * s, 4, 9, 2, 0.95, 3.4, 5); if (R() < 0.6) fx.flame(g.x + (R() - 0.5) * s, g.y + 3, g.z + (R() - 0.5) * s, 1, 7, 0, 4, 0.7); } } else if (g.hp < g.max * 0.55 && dt && R() < dt * 9) fx.smoke(g.x, g.y + g.h * 0.4, g.z, 3, 7, 1, 0.8, 2.2, 3);
      if (g.sp && dt && ship && R() < dt * 5) fx.emit(3, g.x - Math.sin(g.yaw) * 44, 0.6, g.z + Math.cos(g.yaw) * 44, 0, 1, 0, 2.6, 2.5, 8, 0.9, 0.95, 0.97, 0.28, 1);
    }
    const sync = (list, map, mk, up) => { const s = new Set(); for (const o of list) { s.add(o); let m = map.get(o); if (!m) { m = mk(o); map.set(o, m); } up(m, o); } for (const [k, m] of map) if (!s.has(k)) { map.delete(k); if (map === this.chutes) { m.visible = false; this.freeChutes.push(m); } else this.group.remove(m); } };
    sync(sim.bombs, this.bombs, () => { const m = new T.Mesh(this.bg ||= bombGeometry(2.1), this.bm ||= new T.MeshStandardMaterial({ color: 0x55594f, roughness: 0.6, metalness: 0.3 })); m.scale.setScalar(sim.kind === 'bomb' ? 4 : 2.8); this.group.add(m); return m; }, (m, b) => { m.position.set(b.x, b.y, b.z); m.lookAt(b.x - b.vx, b.y - b.vy, b.z - b.vz); });
    sync(sim.chutes, this.chutes, () => { const m = this.freeChutes.pop() || chuteMesh(); if (!m.parent) this.group.add(m); return m; }, (m, c) => { m.visible = c.t > -0.3; m.position.set(c.x, c.y, c.z); m.scale.setScalar(1.7 * clamp((c.t + 0.3) * 1.4, 0.2, 1)); m.rotation.set(Math.sin(t * 1.4 + c.id) * 0.16, c.id, Math.cos(t * 1.1 + c.id) * 0.16); });
    sync(sim.pickups, this.pick, (q) => { const m = medal(q.kind); this.group.add(m); return m; }, (m, q) => { m.position.set(q.x, q.y, q.z); m.rotation.set(sim.kind === 'iso' ? 0.9 : 0.35, t * 2.2, 0); });
    // shells and tracers
    const tr = []; let n = 0; const C = this.C ||= new T.Color(); for (const b of sim.bullets) { if (b.orb) { if (n < 420) { this.M.makeTranslation(b.x, b.y, b.z); this.orbs.setMatrixAt(n, this.M); this.rim.setMatrixAt(n, this.M); this.orbs.setColorAt(n, b.side ? C.setRGB(5, 2.2, 0.5) : C.setRGB(4.6, 1.2, 0.7)); n++; } } else if (b.big || sim.railed || (b.id = (b.id ?? (this.bn = (this.bn || 0) + 1))) % 2 === 0) tr.push(b); }
    this.orbs.count = this.rim.count = n; this.orbs.instanceMatrix.needsUpdate = this.rim.instanceMatrix.needsUpdate = true; if (this.orbs.instanceColor) this.orbs.instanceColor.needsUpdate = true; fx.tracers(tr, sim.kind === 'scroll' ? 0.03 : 0.024);
    // aircraft shadows on the ground in the overview scenes
    let s = 0; if (sim.kind === 'iso' || sim.kind === 'scroll' || sim.kind === 'bomb') for (const p of sim.planes) { if (p.blown || p.wait > 0 || s > 88) continue; const k = clamp(p.y / 60, 0, 1), g = surface(p.x, p.z), h = p.y - g, w = PLANES[p.type].size[0] * 2 * SCALE * (p.big || 1) * 1.1, o = sim.kind === 'iso' ? 0.12 : 0.3; void k; this.E.set(0, -p.yaw, 0); this.M.compose(V(p.x + h * o, surface(p.x + h * o, p.z + h * o) + 0.9, p.z + h * o), this.Q.setFromEuler(this.E), V(w, 1, w)); this.shad.setMatrixAt(s++, this.M); } this.shad.count = s; this.shad.instanceMatrix.needsUpdate = true;
  }

  /** Turns simulation events into effects; sound and HUD listen as well. */
  event(e, sim) {
    const fx = this.fx;
    switch (e.type) {
      case 'gun': { const p = e.id && sim.planes.find((q) => q.id === e.id); if (!p) break; const S = PLANES[p.type].size, turret = e.turret; if (turret) { const t = sim.turret(p); fx.glow(t.x + t.dx * 5, t.y + t.dy * 5 - 0.6, t.z + t.dz * 5, 2.2, 7, 4.5, 1.6, 0.045); break; } if (e.orb) { fx.glow(p.x, p.y, p.z, 5, 6, 3, 1, 0.08); break; } const s = p.gun % 2 ? 1 : -1; for (const k of sim.railed ? [-1, 1] : [s]) { const o = k * S[0] * SCALE * (sim.railed ? 0.3 : 0.42), f = S[2] * SCALE * 0.5; fx.emit(2, p.x + Math.cos(p.yaw) * Math.cos(p.roll) * o + Math.sin(p.yaw) * f, p.y - Math.sin(p.roll) * o, p.z + Math.sin(p.yaw) * Math.cos(p.roll) * o - Math.cos(p.yaw) * f, p.vx, p.vy, p.vz, 0.045, e.cannon ? 3 : 2.1, 1.2, 8, 5, 1.8, 1, 0); } break; }
      case 'spark': fx.spark(e.x, e.y, e.z, e.n * 2, e.vx, e.vy, e.vz); if (Math.random() < 0.3) fx.chunk(e.x, e.y, e.z, (e.vx || 0) * 0.6 + (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (e.vz || 0) * 0.6 + (Math.random() - 0.5) * 30, 0.5); break;
      case 'impact': if (e.sea) fx.splash(e.x, e.z, 0.35); else fx.dust(e.x, e.y, e.z, 0.5); break;
      case 'explode': fx.explosion(e.x, e.y, e.z, e.size, e.vx * 0.5, 0, e.vz * 0.5); if (e.sea) fx.splash(e.x, e.z, 3); if (e.land) { fx.dust(e.x, e.y, e.z, 2.6); this.fires(e.x, e.y, e.z); } this.kick(e, 0.5 * e.size); break;
      case 'bomb': fx.explosion(e.x, e.y + 3, e.z, e.sea ? 0.7 : 1.7); if (e.sea) fx.splash(e.x, e.z, 4.5); else fx.dust(e.x, e.y, e.z, 3); this.kick(e, 0.6); break;
      case 'ground': fx.explosion(e.x, e.y + 5, e.z, e.boss ? 5 : clamp(e.r / 9, 0.8, 3.4)); if (e.kind === 'fuel' || e.kind === 'freighter' || e.boss) for (let i = 0; i < (e.boss ? 7 : 3); i++) setTimeout(() => fx.explosion(e.x + (Math.random() - 0.5) * e.r, e.y + 6 + Math.random() * 10, e.z + (Math.random() - 0.5) * e.r, 1.6), 250 + i * 260); this.kick(e, 0.7); break;
      case 'flak': fx.flak(e.x, e.y, e.z); this.kick(e, 0.35); break;
      case 'aagun': fx.glow(e.x, e.y, e.z, e.big ? 12 : 6, 7, 5, 2, 0.09); if (e.big) fx.smoke(e.x, e.y, e.z, 0, 3, 0, 0.3, 2, 1.4); break;
      case 'scrape': if (e.sea) fx.splash(e.x, e.z, 1); else fx.dust(e.x, e.y, e.z, 1); break;
      case 'pickup': for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; fx.emit(2, e.x, e.y, e.z, Math.cos(a) * 34, Math.random() * 20, Math.sin(a) * 34, 0.6, 1.4, 0.2, 3, 4, 2, 1, 1.5); } break;
      case 'bossdown': this.e.final.uniforms.flash.value = 0.55; break;
      case 'special': { const p = sim.players[e.player]; this.e.final.uniforms.flash.value = 0.22; if (p) this.flypast(p); break; }
    }
  }
  fires(x, y, z) { for (let i = 0; i < 12; i++) setTimeout(() => { this.fx.flame(x + (Math.random() - 0.5) * 9, y + 1, z + (Math.random() - 0.5) * 9, 0, 6, 0, 3.4, 0.8); this.fx.smoke(x, y + 3, z, 4, 11, 2, 0.95, 3.2, 5); }, i * 240); }
  /** The squadron sweeping past during a special attack. */
  flypast(p) { const l = []; for (let i = 0; i < 5; i++) { const a = this.acquire(p.type, {}); l.push({ a, o: [(i - 2) * 34, 8 + (i % 2) * 7, -160 - Math.abs(i - 2) * 34] }); } this.sweep = { l, t: 0, p }; }
  kick(e, k) { for (const c of this.cams) { const d = c.cam.position.distanceTo(V(e.x, e.y ?? c.cam.position.y, e.z)); c.shake = Math.min(1.4, c.shake + k * clamp(1 - d / 520, 0, 1)); } }

  frameSweep(dt) { const w = this.sweep; if (!w) return; w.t += dt; const p = w.p, c = Math.cos(p.yaw), s = Math.sin(p.yaw), f = 320 * w.t; for (const { a, o } of w.l) { a.root.position.set(p.x + c * o[0] + s * (o[2] + f), p.y + o[1], p.z + s * o[0] - c * (o[2] + f)); a.root.rotation.set(0, -p.yaw, 0); a.spin(dt); if (Math.random() < 0.7) this.fx.glow(a.root.position.x + s * 12, a.root.position.y, a.root.position.z - c * 12, 3, 8, 5, 1.6, 0.05); } if (w.t > 2) { for (const { a } of w.l) this.release(a); this.sweep = null; } }

  // --- cameras ---------------------------------------------------------------------------------------
  put(c, pos, look, up, k, dt, fov) {
    if (!c.init || k >= 99) { c.pos.copy(pos); c.look.copy(look); c.up.copy(up); c.fov = fov; c.init = true; } else { const a = damp(k, dt); c.pos.lerp(pos, a); c.look.lerp(look, a); c.up.lerp(up, damp(5, dt)).normalize(); c.fov = lerp(c.fov, fov, damp(4, dt)); }
    c.shake = Math.max(0, c.shake - dt * 1.7); const s = c.shake * c.shake * (this.noShake ? 0.15 : 1), n = this.time * 31; c.cam.position.copy(c.pos); c.cam.position.x += Math.sin(n * 1.3) * s * 1.6; c.cam.position.y += Math.sin(n * 1.7 + 2) * s * 1.6; c.cam.up.copy(c.up); c.cam.lookAt(c.look); if (Math.abs(c.cam.fov - c.fov) > 0.02) { c.cam.fov = c.fov; c.cam.updateProjectionMatrix(); } c.cam.updateMatrixWorld();
  }
  camera(i, sim, p, dt, ex, aspect, rect) {
    const c = this.cams[i], up = V(0, 1, 0), k = sim.kind, r = sim.rail, v = { scene: this.scene, camera: c.cam, rect }; c.shake = Math.max(c.shake, sim.shake * 0.8); const wide = aspect < 1 ? 1.25 : 1;
    const env = { sun: this.sky.dir, color: this.sky.sun.color, si: this.sky.p.si, map: this.scene.environment, night: this.sky.p.night, time: this.time, shake: c.shake };
    if (k === 'free') {
      const x = p.x + p.vx * ex, y = p.y + p.vy * ex, z = p.z + p.vz * ex; this.E.set(p.pitch, -p.yaw, -p.roll); const q = this.Q.setFromEuler(this.E).clone(), lk = this.look;
      if (this.view === 'cockpit' && p.hp > 0) { const eye = this.planes.get(p.id)?.data.eye; const o = V(0, 1.9, 0.4); if (eye) o.set(eye.x ?? eye[0], eye.y ?? eye[1], eye.z ?? eye[2]).multiplyScalar(SCALE); o.applyQuaternion(q); const h = V(Math.sin(lk[0]) * Math.cos(lk[1]), Math.sin(lk[1]), -Math.cos(lk[0]) * Math.cos(lk[1])).applyQuaternion(q); this.put(c, V(x, y, z).add(o), V(x, y, z).add(o).addScaledVector(h, 100), V(0, 1, 0).applyQuaternion(q), 99, dt, p.boosting ? 76 : 70); this.hide = p.id; const pit = (this.pits ||= {})[PLANES[p.type].side] ||= new Cockpit(PLANES[p.type].side); env.inv = q.clone().invert(); pit.camera.fov = 70; pit.update(dt, p, env, lk); v.overlay = { scene: pit.scene, camera: pit.camera }; return v; }
      this.hide = this.hide === p.id ? null : this.hide; const sc = PLANES[p.type].size[2] / 4.6, dist = (31 + (p.boosting ? 7 : 0)) * sc * wide; this.E.set(p.pitch * 0.92, -p.yaw - lk[0], -p.roll * 0.28); const q2 = this.Q.setFromEuler(this.E).clone();
      if (p.hp <= 0) { const a = this.time * 0.5; this.put(c, V(x + Math.cos(a) * 62, y + 24, z + Math.sin(a) * 62), V(x, y, z), up, 3, dt, 55); return v; }
      const off = V(0, 9 * sc, dist).applyQuaternion(q2), ah = V(0, 3.4 * sc + Math.sin(lk[1]) * 60, -90).applyQuaternion(q2); if (p.trick > 0 && p.trickKind === 'immel') { off.set(-Math.sin(p.y0) * dist * 1.2, 14, Math.cos(p.y0) * dist * 1.2); if (p.yaw !== p.y0) off.multiplyScalar(0.8); ah.set(0, 0, 0); this.put(c, V(x, y, z).add(off), V(x, y, z), up, 7, dt, 62); return v; }
      const g = surface(x + off.x, z + off.z) + 3; const pos = V(x, y, z).add(off); pos.y = Math.max(pos.y, g); // the camera keeps up with the aircraft, only the swing is damped
      if (c.init) { c.pos.x += p.vx * dt; c.pos.y += p.vy * dt; c.pos.z += p.vz * dt; c.look.x += p.vx * dt; c.look.y += p.vy * dt; c.look.z += p.vz * dt; } this.put(c, pos, V(x, y, z).add(ah), V(0, 1, 0).applyQuaternion(q2), 7.5, dt, (p.boosting ? 68 : 58) * (aspect < 1 ? 1.18 : 1)); return v;
    }
    const o = { x: r.x + Math.sin(r.yaw) * (r.v || 0) * ex, z: r.z - Math.cos(r.yaw) * (r.v || 0) * ex }, sn = Math.sin(r.yaw), cs = Math.cos(r.yaw), W = (u, vv, y) => V(o.x + cs * u + sn * vv, y, o.z + sn * u - cs * vv); const L = sim.players.filter((q) => q.hp > 0), mu = L.length ? L.reduce((a, q) => a + q.u, 0) / L.length : 0;
    if (k === 'scroll') { const pan = clamp((1.75 - aspect) / 1.3, 0.12, 0.95), u = this.camU = lerp(this.camU || 0, mu * pan, damp(4, dt)), y = sim.alt, z = aspect < 1 ? 1.16 : 1; this.put(c, W(u, -88 * z, y + 172 * z), W(u, 20, y), V(sn, 0.2, -cs), 99, dt, 50); return v; }
    if (k === 'iso') { const u = this.camU = lerp(this.camU || 0, mu * clamp((1.9 - aspect) / 1.6, 0.25, 0.9), damp(3.5, dt)), g = surface(o.x, o.z); this.camG = lerp(this.camG ?? g, g, damp(1.2, dt)); const z = aspect < 1 ? 1.3 : 1; this.put(c, W(u + 205 * z, -235 * z, this.camG + 268 * z), W(u - 6, 34, this.camG + 48), up, 99, dt, 29); return v; }
    if (k === 'gunner') { const t = sim.turret(p), d = V(t.dx, t.dy, t.dz), post = this.post ||= new GunPost(); this.E.set(p.gp || 0, -(r.yaw + Math.PI + (p.gy || 0)), 0); env.inv = this.Q.setFromEuler(this.E).clone().invert(); if (p.hp <= 0) { this.put(c, V(p.x + 50, p.y + 20, p.z + 50), V(p.x, p.y, p.z), up, 3, dt, 55); return v; } this.put(c, V(t.x + p.vx * ex, t.y, t.z + p.vz * ex), V(t.x + p.vx * ex, t.y, t.z + p.vz * ex).add(d.multiplyScalar(100)), up, 99, dt, 62 * (aspect < 1 ? 1.15 : 1)); post.camera.fov = c.cam.fov; post.update(dt, p, env); v.overlay = { scene: post.scene, camera: post.camera }; return v; }
    // bomb sight
    const imp = (r.v || r.speed) * 3.4, u = p.u; this.put(c, W(u, 26, p.y - 6), W(u, imp * 0.86, 0), V(sn, 0, -cs), 99, dt, aspect < 1 ? 52 : 40); return v;
  }
  /** Point on the ground where a bomb dropped now will fall. */
  impact(sim, p) { const v = (sim.rail.v || sim.rail.speed) * 3.4, o = sim.world(p.u, p.v + v), side = 0; void side; return V(o.x, surface(o.x, o.z), o.z); }

  /** Draws a frame. views: which players get a window. */
  frame(sim, dt, ex = 0, who = [0]) {
    const E = this.e, a = E.W / E.H; this.sync(sim, dt, ex); this.frameSweep(dt); const shared = sim.kind === 'scroll' || sim.kind === 'iso'; if (shared) who = who.slice(0, 1); const n = who.length, land = a > 1.1; this.hide = null;
    const rect = (i) => n === 1 ? [0, 0, 1, 1] : n === 2 ? (land ? [i * 0.5, 0, 0.5, 1] : [0, 0.5 - i * 0.5, 1, 0.5]) : [(i % 2) * 0.5, i < 2 ? 0.5 : 0, 0.5, 0.5]; this.rects = who.map((_, i) => rect(i)); const views = who.map((w, i) => { const r = rect(i), p = sim.players[w]; const v = this.camera(i, sim, p, dt, ex, a * r[2] / r[3], r); return v; });
    if (n > 1) views.forEach((v, i) => { const id = v.overlay && sim.kind === 'free' ? sim.players[who[i]].id : null; v.before = () => { for (const w of who) { const q = this.planes.get(sim.players[w].id); if (q && id) q.root.visible = sim.players[w].id !== id; else if (q && sim.players[w].hp > 0) q.root.visible = true; } }; });
    else if (sim.kind === 'gunner' || (sim.kind === 'bomb')) { const q = this.planes.get(sim.players[who[0]].id); if (q) q.root.visible = sim.kind === 'gunner'; }
    const focus = sim.players[who[0]]; this.draw(views, dt, sim.kind === 'iso' ? (() => { const o = sim.world(0, 30); return V(o.x, surface(o.x, o.z) + 30, o.z); })() : V(focus.x, focus.y, focus.z)); this.views = views; const F = E.final.uniforms, p = focus; F.hurt.value = lerp(F.hurt.value, clamp((p.hurt || 0) * 1.6 + (p.hp < p.max * 0.25 && p.hp > 0 ? 0.25 + 0.12 * Math.sin(this.time * 5) : 0), 0, 0.8), damp(10, dt)); F.warp.value = lerp(F.warp.value, sim.kind === 'free' && p.boosting ? 0.05 : 0, damp(4, dt));
  }
  draw(views, dt, focus) {
    const c = views[0].camera, F = this.e.final.uniforms; c.updateMatrixWorld(); F.flash.value = Math.max(0, F.flash.value - dt * 1.4); this.land.update(c.position, 2); this.stat.update(c.position); this.trees.update(views.map((v) => v.camera)); this.sky.update(dt, c.position, focus); this.fx.update(dt, c.position); this.e.sunScreen = views.length === 1 ? this.sky.sunOnScreen(c) : null; this.e.render(views, dt);
  }
  /** World position to pixels of a view: { x, y, on }. */
  project(i, x, y, z, w, h) { const r = this.rects?.[i] || [0, 0, 1, 1], v = (this.pv ||= V(0, 0, 0)).set(x, y, z).project(this.cams[i].cam), f = v.z < 1; return { x: (r[0] + (v.x * 0.5 + 0.5) * r[2]) * w, y: (1 - r[1] - (v.y * 0.5 + 0.5) * r[3]) * h, nx: v.x, ny: v.y, on: f && Math.abs(v.x) < 1 && Math.abs(v.y) < 1, front: f }; }
}
export { zero, smooth, wrap, rng };
