// Film sequences and talking portraits: the title backdrop, scrambles,
// take-offs, homecomings, and the briefing room with its sculpted cast.
import * as T from '../vendor/three.min.js';
import { TAU, clamp, damp, lerp, smooth } from '../util.js';
import { AIRFIELDS, LONDON, RADARS, TOWNS, height, shore } from '../sim/world.js';
import { PLANES } from '../data/planes.js';
import { makeBust, makeFigure } from './people.js';
import { makeGrass } from './scenery.js';

const V = (x, y, z) => new T.Vector3(x, y, z);
const RAF = ['ashford', 'nowak', 'hale', 'cartwright', 'kestrel'];
export const sideOf = (n) => (RAF.includes(n) ? 'raf' : 'lw');

/** The plotting-table map of the Channel, also used by the campaign screen. */
export function paintMap(w = 1024, h = 768, { x0 = -17500, z0 = -21500, span = 34000, dark = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), k = 4, im = g.createImageData(w / k, h / k), s = span / w * k;
  for (let j = 0; j < h / k; j++) for (let i = 0; i < w / k; i++) { const x = x0 + i * s, z = z0 + j * s, d = shore(x, z), o = (j * w / k + i) * 4, n = ((i * 7919 + j * 104729) % 13) - 6; let q; if (d > 0) { const t = clamp(height(x, z) / 190, 0, 1); q = [214 - 34 * t, 196 - 44 * t, 146 - 40 * t]; if (d < s * 1.4) q = [70, 58, 40]; } else q = [128 + clamp(-d / 90, 0, 26) * -1, 158 - clamp(-d / 80, 0, 34), 158 - clamp(-d / 90, 0, 26)]; if (dark) q = q.map((v) => v * 0.5); im.data.set([q[0] + n, q[1] + n, q[2] + n, 255], o); }
  const t = document.createElement('canvas'); t.width = w / k; t.height = h / k; t.getContext('2d').putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, w, h);
  const P = (x, z) => [(x - x0) / span * w, (z - z0) / span * w]; g.strokeStyle = 'rgba(60,40,20,.25)'; g.lineWidth = 1; for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(i * w / 11, 0); g.lineTo(i * w / 11, h); g.moveTo(0, i * w / 11); g.lineTo(w, i * w / 11); g.stroke(); }
  g.textAlign = 'left'; g.font = `600 ${w / 62}px "Special Elite",serif`; const name = { biggin: 'Biggin Hill', guines: 'Guînes', dover: 'Dover' }; const lab = (n, x, z, col) => { const [a, b] = P(x, z); g.fillStyle = col; g.fillText(n, a + w / 110, b + w / 200); };
  for (const q of TOWNS) { const [a, b] = P(q.x, q.z); g.fillStyle = '#3a2c1c'; g.fillRect(a - 3, b - 3, 6, 6); lab(name[q.id] || q.id[0].toUpperCase() + q.id.slice(1), q.x, q.z, '#3a2c1c'); } for (const q of AIRFIELDS) { const [a, b] = P(q.x, q.z); g.strokeStyle = q.side === 'raf' ? '#1d3f7a' : '#8a1c14'; g.lineWidth = w / 340; g.beginPath(); g.arc(a, b, w / 130, 0, TAU); g.stroke(); lab(name[q.id] || q.id[0].toUpperCase() + q.id.slice(1), q.x, q.z, g.strokeStyle); } for (const q of RADARS) { const [a, b] = P(q.x, q.z); g.fillStyle = '#1d3f7a'; g.beginPath(); g.moveTo(a, b - w / 100); g.lineTo(a - w / 170, b + 4); g.lineTo(a + w / 170, b + 4); g.fill(); } g.font = `600 ${w / 40}px "Special Elite",serif`; lab('LONDON', LONDON.x, LONDON.z, '#2a1f14');
  return { canvas: c, P };
}

/** Portrait room: one or two busts in front of a painted backdrop. */
export class Room {
  constructor(engine) {
    this.e = engine; this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(24, 1, 0.1, 100); this.busts = new Map(); this.time = 0; const env = new T.Scene(), sky = new T.Mesh(new T.SphereGeometry(5, 24, 16), new T.ShaderMaterial({ side: T.BackSide, toneMapped: false, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){vec3 d=normalize(p);float win=smoothstep(.55,.75,-d.x)*smoothstep(-.1,.2,d.y)*(1.-smoothstep(.55,.7,d.y));gl_FragColor=vec4(mix(vec3(.13,.1,.075),vec3(.34,.37,.42),smoothstep(-.4,.8,d.y))+win*vec3(3.,2.9,2.7),1.);}' })); env.add(sky); const pm = new T.PMREMGenerator(engine.r); this.scene.environment = pm.fromScene(env, 0.02).texture; this.scene.environmentIntensity = 0.75;
    const k = this.key = new T.DirectionalLight(0xffeed8, 2.7); k.position.set(-4, 4.5, 6); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.5, far: 20 }); k.shadow.bias = -0.002; k.shadow.normalBias = 0.03; k.shadow.radius = 4; this.scene.add(k); const rim = new T.DirectionalLight(0x9fc4ff, 2.4); rim.position.set(4, 3, -5); this.scene.add(rim);
    this.back = {};
  }
  backdrop(side) {
    if (this.back[side]) return this.back[side]; const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const g = c.getContext('2d'), raf = side === 'raf', gr = g.createLinearGradient(0, 0, 1600, 900); gr.addColorStop(0, raf ? '#5c6a62' : '#6d6350'); gr.addColorStop(1, raf ? '#232b2a' : '#2a241b'); g.fillStyle = gr; g.fillRect(0, 0, 1600, 900); g.filter = 'blur(3px)'; const { canvas } = paintMap(1024, 768); g.save(); g.translate(raf ? 760 : 700, 90); g.rotate(-0.015); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-18, -8, 780, 590); g.fillStyle = '#5a4128'; g.fillRect(-24, -24, 772, 584); g.drawImage(canvas, 0, 0, 724, 536); g.strokeStyle = '#a32018'; g.lineWidth = 5; g.beginPath(); g.moveTo(480, 470); g.quadraticCurveTo(350, 350, 250, 180); g.stroke(); g.restore();
    if (raf) { g.fillStyle = '#1d2220'; g.fillRect(90, 90, 420, 470); g.fillStyle = '#2c3431'; g.fillRect(102, 102, 396, 446); g.font = '600 30px "Barlow Condensed",sans-serif'; ['610', '501', '32', '72', '303', '19'].forEach((n, i) => { g.fillStyle = '#d9d6c4'; g.fillText(n, 124, 160 + i * 66); for (let j = 0; j < 4; j++) { g.fillStyle = j <= (i * 7) % 4 ? ['#c43a2b', '#d6b13c', '#3f74b8', '#5aa35a'][j] : '#111'; g.beginPath(); g.arc(230 + j * 66, 150 + i * 66, 13, 0, TAU); g.fill(); } }); } else { const l = g.createLinearGradient(120, 0, 520, 0); l.addColorStop(0, '#dfe6e4'); l.addColorStop(1, '#a9bcc4'); g.fillStyle = '#3c2f20'; g.fillRect(100, 70, 420, 560); g.fillStyle = l; for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) g.fillRect(120 + i * 195, 90 + j * 180, 180, 165); }
    g.fillStyle = raf ? '#33291d' : '#3a2c1b'; g.fillRect(0, 690, 1600, 210); g.fillStyle = 'rgba(255,220,160,.12)'; g.fillRect(0, 690, 1600, 8); g.filter = 'none'; const sh = g.createRadialGradient(560, 380, 100, 800, 450, 1050); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.7)'); g.fillStyle = sh; g.fillRect(0, 0, 1600, 900); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const m = new T.Mesh(new T.PlaneGeometry(32, 18), new T.MeshBasicMaterial({ map: t, color: 0xe6e6e6 })); m.position.set(0, 0.5, -14); this.scene.add(m); return (this.back[side] = m);
  }
  async show(name) { this.want = name; if (!this.busts.has(name)) { const b = await makeBust(name); b.root.visible = false; this.scene.add(b.root); this.busts.set(name, b); } if (this.want !== name) return; for (const [n, b] of this.busts) b.root.visible = n === name; const s = sideOf(name); this.backdrop(s); for (const k of Object.keys(this.back)) this.back[k].visible = k === s; this.cur = this.busts.get(name); }
  set talking(v) { if (this.cur) this.cur.talking = v; }
  /** x: where the head goes, -1 .. 1 */
  frame(dt, { x = -0.45, zoom = 1, turn = 0.32 } = {}) {
    this.time += dt; const a = this.e.W / this.e.H, c = this.cam, d = (a < 0.8 ? 15 : 11.6) / zoom; if (this.cur) { this.cur.root.rotation.y = turn + Math.sin(this.time * 0.35) * 0.05; this.cur.update(dt, this.time); } const half = Math.tan(12 / 57.3) * d * a; const cx = -x * half; c.position.set(cx + Math.sin(this.time * 0.16) * 0.22, -0.35 + (a < 0.8 ? -1.6 : 0), d); c.lookAt(cx, -0.65 + (a < 0.8 ? -1.6 : 0), 0); for (const k of Object.keys(this.back)) { this.back[k].position.x = cx * 1.1; this.back[k].scale.setScalar(a > 1.8 ? a / 1.7 : 1); } const F = this.e.final.uniforms, ex = F.expo.value; F.expo.value = 0.92; this.e.sunScreen = null; this.e.render([{ scene: this.scene, camera: c }], dt); F.expo.value = ex;
  }
}

/** Level of an airfield's turf (the field is a flat disc, see scenery.js). */
const field = (f) => height(f.x, f.z) + 0.25;

/** Directed shots in the open world. */
export class Cinema {
  constructor(stage) { this.s = stage; this.t = 0; this.cam = new T.PerspectiveCamera(45, 1, 0.3, 60000); this.act = null; this.set = []; }
  clear() { for (const f of this.set) f(); this.set = []; this.act = null; this.kind = ''; }
  plane(type, o = {}) { const a = this.s.acquire(type, o); a.root.scale.setScalar(o.scale || 1); a.root.rotation.set(0, 0, 0); a.setGear(!!o.gear); this.set.push(() => { a.setGear(false); this.s.release(a); }); return a; }
  async figure(kind, person) { const f = await makeFigure(kind, person, { detail: 1 }); this.s.group.add(f.root); f.root.traverse((m) => { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }); this.set.push(() => this.s.group.remove(f.root)); return f; }

  /** Backdrop of the menus: a flight over the Channel. */
  title(side = 'raf', sky = 'morning') {
    this.clear(); this.s.clear(); this.s.setSky(sky, { clouds: 0.75, base: 760, seed: 11 }); this.s.sky.setShadowBox(50); const types = side === 'raf' ? ['spitfire', 'spitfire', 'hurricane'] : ['bf109', 'bf109', 'he111'], P = types.map((t, i) => ({ a: this.plane(t, { scale: 1 }), o: [[0, 0, 0], [15, -1.5, 13], [-17, 1, 17]][i], i })); this.s.land.prepare(V(-3200, 400, 1500)); let x = -3200; this.kind = 'title';
    this.act = (dt, t) => { x += 62 * dt; if (x > 9500) x = -9500; const y = 420, z = 1300 + Math.sin(x / 2600) * 500, c = V(x, y, z); for (const { a, o, i } of P) { a.root.position.set(x - o[2] + Math.sin(t * 0.5 + i) * 0.8, y + o[1] + Math.sin(t * 0.8 + i * 2) * 0.5, z + o[0] + Math.sin(t * 0.37 + i) * 0.6); a.root.rotation.set(Math.sin(t * 0.6 + i) * 0.02, -Math.PI / 2, Math.sin(t * 0.55 + i * 1.7) * 0.07); a.spin(dt); } const an = 2.5 + Math.sin(t * 0.07) * 0.75, r = 24 + Math.sin(t * 0.11) * 5; this.cam.position.set(c.x + Math.cos(an) * -r * 0.9, c.y + 3 + Math.sin(t * 0.09) * 4, c.z + Math.sin(an) * r + 6); this.look(c.x - 3, c.y + 0.6, c.z - 1, 42); return c; }; this.t = 0;
  }
  /** An aircraft on the grass, seen from a slowly circling camera (menus). */
  show(type) {
    const side = PLANES[type].side, f = AIRFIELDS.find((a) => a.id === (side === 'raf' ? 'hawkinge' : 'wissant')), gx = f.x + 40, gz = f.z + 60; if (this.kind === 'show' && this.showing === type) return; const t0 = this.kind === 'show' ? this.t : 0;
    this.clear(); this.s.clear(); this.s.setSky('morning', { clouds: 0.5, base: 900, seed: 5 }); this.s.sky.setShadowBox(24); this.s.land.prepare(V(gx, 60, gz)); const a = this.plane(type, { gear: true }), S = PLANES[type].size, gy = field(f), tail = { he111: 0.13, do17: 0.13, ju88: 0.11 }[type] || 0.2; a.root.position.set(gx, gy + a.gearHeight, gz); a.root.rotation.set(tail, Math.PI, 0); this.lawn(gy); this.kind = 'show'; this.showing = type; this.t = t0;
    this.act = (dt, t) => { a.spin(dt * 0.12); const an = 0.85 + Math.sin(t * 0.13) * 1.05, w = this.s.e.W / this.s.e.H, r = S[0] * (w < 1 ? 4.1 : 2.55) + 1.5, c = Math.cos(an), s = Math.sin(an), k = w < 1 ? 0 : S[0] * 0.72; this.cam.position.set(gx + s * r, gy + 1.6 + S[0] * 0.34, gz + c * r); this.look(gx - c * k, gy + (w < 1 ? -S[0] * 0.75 : 1.2), gz + s * k, 38); return V(gx, gy, gz); };
  }
  /** Real blades of grass round the camera on the field. */
  lawn(y) { const n = Math.round(26000 * this.s.q.view); this.grass ||= makeGrass(n); this.s.group.add(this.grass.mesh); this.lawnY = y; this.set.push(() => { this.s.group.remove(this.grass.mesh); this.lawnY = null; }); }
  look(x, y, z, fov = 45) { const a = this.s.e.W / this.s.e.H; this.cam.up.set(0, 1, 0); this.cam.lookAt(x, y, z); const f = a < 1 ? Math.min(80, fov * 1.5) : fov; if (Math.abs(f - this.cam.fov) > 0.01) { this.cam.fov = f; this.cam.updateProjectionMatrix(); } this.cam.updateMatrixWorld(); }

  /** Pilots run to their machines, engines start, the flight takes off. */
  async scramble(side, type, hero, { sky = 'morning', clouds = 0.5 } = {}) {
    this.clear(); this.s.clear(); const f = AIRFIELDS.find((a) => a.id === (side === 'raf' ? 'hawkinge' : 'wissant')), gx = f.x + 40, gz = f.z + 60, G = () => field(f); this.s.setSky(sky === 'night' ? 'dusk' : sky, { clouds, base: 900, seed: 5 }); this.s.sky.setShadowBox(34); this.s.land.prepare(V(gx, 60, gz));
    const big = ['he111', 'ju88', 'do17', 'bf110', 'ju87'].includes(type), gap = big ? 30 : 17, planes = [0, 1, 2].map((i) => { const a = this.plane(type, { gear: true }); a.root.position.set(gx + (i - 0.5) * gap, G(gx, gz) + a.gearHeight, gz); a.base = big && type !== 'ju87' && type !== 'bf110' ? 0.13 : 0.2; if (type === 'ju88') a.base = 0.11; a.root.rotation.set(a.base, Math.PI, 0); return a; }), body = side === 'raf' ? 'rafpilot' : 'lwpilot', ppl = side === 'raf' ? [hero, 'nowak', 'cartwright'] : [hero, hero === 'brenner' ? 'lindner' : 'brenner', 'voss'], crew = side === 'raf' ? 'erk' : 'mechanic';
    const P = await Promise.all(ppl.map((n) => this.figure(body, n))), M = await Promise.all([0, 1].map(() => this.figure(crew, side === 'raf' ? 'nowak' : 'lindner')));
    P.forEach((p, i) => { p.x0 = gx + (i - 0.5) * gap * 0.55 - 3; p.z0 = gz + 34 + i * 2.6; }); M.forEach((m, i) => { m.root.position.set(gx + (i ? gap * 1.5 : -gap) * 0.62, G(gx, gz), gz + 6.5); m.root.rotation.y = i ? 0.4 : -0.3; }); const D = 13.5; this.lawn(G()); this.kind = 'scramble'; this.dur = D; this.t = 0; this.cues = [[0.1, 'bell'], [4.2, 'engine'], [8.2, 'takeoff']];
    this.act = (dt, t) => {
      P.forEach((p, i) => { const u = t * 5.4, tx = gx + (i - 0.5) * gap + 2.6, z = Math.max(p.z0 - u, gz + 4.4), k = clamp((p.z0 - z) / (p.z0 - gz - 4.4), 0, 1), x = lerp(p.x0, tx, k), run = z > gz + 4.5; p.root.position.set(x, G(x, z), z); p.root.rotation.y = Math.PI + Math.atan2(-(tx - p.x0), 30) * -1; p.root.visible = t < 7.5; p.update(t + i * 0.23, run ? 'run' : 'talk'); }); M.forEach((m, i) => m.update(t + i, t > 6.6 ? 'wave' : 'point'));
      const y0 = G(); planes.forEach((a, i) => { const st = t - 7.6 - i * 0.55, rpm = clamp((t - 4.2 - i * 0.35) / 2.2, 0, 1); a.spin(dt, rpm); if (st > 0) { const v = st * st * 7.2, lift = Math.max(0, st - 2.3); a.root.position.set(gx + (i - 0.5) * gap, y0 + a.gearHeight + lift * lift * 3.1 + Math.abs(Math.sin(v * 0.35)) * 0.06 * (lift > 0 ? 0 : 1), gz + v); a.root.rotation.x = lerp(a.base, 0, smooth(0.5, 1.8, st)) + clamp(lift, 0, 1) * 0.13; if (lift > 1.4) a.setGear(false); else if (Math.random() < 0.5 && lift <= 0) this.s.fx.dust(a.root.position.x, y0, gz + v - 5, 0.4); } else if (rpm > 0 && rpm < 0.7 && Math.random() < 0.4) this.s.fx.smoke(a.root.position.x + (Math.random() - 0.5) * 2, y0 + 2, gz + 2, 0, 1.5, -5, 0.25, 0.5, 1.2); });
      const c = this.cam; if (t < 2.7) { const z = P[0].root.position.z; c.position.set(P[0].root.position.x - 3.4 + t * 0.5, y0 + 1.25, z - 5.2 - t * 0.5); this.look(P[0].root.position.x + 0.7, y0 + 1.2, z, 40); } else if (t < 5) { const p = P[0].root.position; c.position.set(gx - gap * 0.5 + 9, y0 + 1.7, gz + 13 - (t - 2.7) * 0.8); this.look(gx - gap * 0.5 + 0.5, y0 + 1.75, gz + 1.5, 44); void p; } else if (t < 7.7) { c.position.set(gx - gap * 0.9 - 4 + (t - 5) * 1.2, y0 + 1.1, gz + 13); this.look(gx + gap * 0.3, y0 + 2.2, gz - 1, 46); } else { c.position.set(gx + gap * 1.5 + 9, y0 + 2.2, gz + 62); const a = planes[0].root.position; this.look(a.x, a.y + 0.5, a.z, 40 - smooth(9, 13, t) * 12); } return t < 2.7 ? P[0].root.position : planes[0].root.position;
    };
  }
  /** Home again: the crew waves by the machine, a roll over the field. */
  async home(side, type, hero, won = true) {
    this.clear(); this.s.clear(); const f = AIRFIELDS.find((a) => a.id === (side === 'raf' ? 'hawkinge' : 'wissant')), gx = f.x - 60, gz = f.z + 120, y0 = field(f); this.s.setSky(won ? 'afternoon' : 'overcast', { clouds: 0.6, base: 900, seed: 9 }); this.s.sky.setShadowBox(30); this.s.land.prepare(V(gx, 60, gz)); const a = this.plane(type, { gear: true }), b = this.plane(type, {}); a.root.position.set(gx, y0 + a.gearHeight, gz - 6); a.base = 0.17; a.root.rotation.set(0.17, 2.5, 0); a.spin(0, 0); if (!won) a.damage(0.6);
    const body = side === 'raf' ? 'rafpilot' : 'lwpilot', names = side === 'raf' ? [hero, 'nowak', 'cartwright'] : [hero, hero === 'brenner' ? 'lindner' : 'brenner', 'voss']; const P = await Promise.all([...names.map((n) => this.figure(body, n)), this.figure(side === 'raf' ? 'erk' : 'mechanic', side === 'raf' ? 'nowak' : 'lindner')]); P.forEach((p, i) => { p.root.position.set(gx - 1.75 + i * 1.2, y0, gz + 2.2 + (i % 2) * 0.5); p.root.rotation.y = 0.34 - i * 0.24; }); this.lawn(y0); this.t = 0; this.kind = 'home'; this.cues = won ? [[1.2, 'takeoff']] : [];
    this.act = (dt, t) => { const k = t % 14; P.forEach((p, i) => p.update(t + i * 0.7, won && k > 1.2 && k < 8 ? ['cheer', 'wave', 'hips', 'wave'][i] : ['talk', 'hips', 'idle', 'hips'][i])); b.root.visible = won; b.root.position.set(gx + 40 - k * 6, y0 + 26 + k, gz - 330 + k * 62); b.root.rotation.set(0, Math.PI + 0.1, smooth(2.2, 4.4, k) * TAU); b.spin(dt); const c = this.cam, s = Math.sin(t * 0.12); c.position.set(gx + 0.4 + s * 1.5, y0 + 1.45, gz + 7.3 + Math.cos(t * 0.1) * 0.5); this.look(gx + 0.2, y0 + 1.5, gz, 38); return P[0].root.position; };
  }
  /** Runs the current shot; onCue gets sound cues. */
  frame(dt, onCue) { if (!this.act) return; const t0 = this.t; this.t += dt; for (const [at, n] of this.cues || []) if (t0 < at && this.t >= at) onCue?.(n); const f = this.act(dt, this.t); if (this.lawnY != null) this.grass.follow(this.cam.position, this.lawnY); this.s.e.final.uniforms.warp.value = 0; this.s.e.final.uniforms.hurt.value = 0; this.s.draw([{ scene: this.s.scene, camera: this.cam }], dt, f); }
}
export { damp };
