// Effects: tracers, muzzle flashes, smoke, fire, explosions, debris, flak,
// splashes, contrails, parachutes. Particles live in one instanced pool.
import * as T from '../vendor/three.min.js';
import { TAU, clamp, fbm2, rng } from '../util.js';
import { AIR, SKYFN } from './sky.js';

function atlas() { // 2x2: smoke, fire, glow/spark, splash
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N * 2; const g = c.getContext('2d'), im = g.createImageData(N * 2, N * 2);
  for (let k = 0; k < 4; k++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * 2 - 1, v = y / N * 2 - 1, r = Math.hypot(u, v), n = fbm2(x / 20 + k * 31, y / 20 + k * 11, 4), n2 = fbm2(x / 20 + k * 31 + 0.3, y / 20 + k * 11 + 0.5, 4); let a, l;
    if (k === 0) { a = clamp((0.95 - r + (n - 0.5) * 1.3) * 1.7, 0, 1); l = clamp(0.6 + (n - n2) * 3.5 - v * 0.3, 0, 1); }
    else if (k === 1) { a = clamp((0.9 - r + (n - 0.5) * 1.7) * 2.1, 0, 1); l = clamp(1.25 - r * 0.9 + (n - 0.5) * 1.6, 0, 1); }
    else if (k === 2) { a = Math.pow(clamp(1 - r, 0, 1), 2.2); l = 1; }
    else { const s = fbm2(Math.atan2(v, u) * 5 + 20, r * 2, 3); a = clamp((s * 1.5 - r) * 2.2, 0, 1); l = 0.9; }
    const i = ((y + (k >> 1) * N) * N * 2 + x + (k & 1) * N) * 4, e = clamp((1 - Math.max(Math.abs(u), Math.abs(v))) * 8, 0, 1); im.data[i] = l * 255; im.data[i + 1] = n * 255; im.data[i + 3] = a * e * 255;
  }
  g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.premultiplyAlpha = false; return t;
}

export class FX {
  constructor(scene, q) {
    this.scene = scene; this.q = q; this.max = Math.round(2600 * q.fx); this.n = 0; this.r = Math.random;
    // struct of arrays: position, velocity, life, size, colour ...
    const F = (k) => new Float32Array(this.max * k); this.p = F(3); this.v = F(3); this.life = F(1); this.ttl = F(1); this.s0 = F(1); this.s1 = F(1); this.rot = F(1); this.kind = F(1); this.col = F(4); this.drag = F(1); this.grav = F(1); this.head = 0;
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = (n) => { const a = new T.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.a = A('aP'); this.b = A('aC'); this.c = A('aK');
    this.mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, uniforms: { ...AIR, t: { value: atlas() }, dens: { value: 1 / 15500 }, lit: { value: new T.Color(1, 1, 1) } }, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aP,aC,aK;varying vec2 vU;varying vec4 vC;varying vec4 vK;varying vec3 vW;
void main(){float c=cos(aK.y),s=sin(aK.y);vec2 q=mat2(c,s,-s,c)*position.xy;vec4 m=viewMatrix*vec4(aP.xyz,1.);m.xy+=q*aP.w;vU=(position.xy*.5+.5)*.5+vec2(mod(aK.x,2.),floor(aK.x/2.))*.5;vC=aC;vK=aK;vW=aP.xyz-cameraPosition;vC.a*=smoothstep(.0,1.,-m.z/(aP.w*.8+2.));gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec2 vU;varying vec4 vC;varying vec4 vK;varying vec3 vW;uniform sampler2D t;uniform float dens;uniform vec3 lit;${SKYFN}
void main(){vec4 a=texture2D(t,vU);float al=a.a*vC.a;if(al<.003)discard;vec3 c;float add=0.;
if(vK.x<.5||vK.x>2.5){c=vC.rgb*(.35+.95*a.r)*lit;}
else if(vK.x<1.5){float h=clamp(vK.z*1.35*a.r,0.,1.);c=mix(vec3(.05,.03,.025),mix(vec3(3.2,.55,.06),vec3(9.,4.6,1.5),smoothstep(.45,1.,h)),smoothstep(.12,.5,h));add=smoothstep(.3,.8,h)*.8;}
else{c=vC.rgb;add=1.;}
float f=1.-exp(-pow(length(vW)*dens*uFogK,1.35));c=mix(c,skyColor(normalize(vec3(vW.x,abs(vW.y)+.01,vW.z))),f*(1.-add*.6));
gl_FragColor=vec4(c*al,al*(1.-add));}`,
    });
    this.mesh = new T.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh); g.instanceCount = 0;
    // tracers: stretched camera-facing ribbons
    this.tm = 420; const tg = new T.InstancedBufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); tg.setIndex([0, 1, 2, 0, 2, 3]);
    this.t0 = new T.InstancedBufferAttribute(new Float32Array(this.tm * 4), 4); this.t1 = new T.InstancedBufferAttribute(new Float32Array(this.tm * 4), 4); this.t0.setUsage(T.DynamicDrawUsage); this.t1.setUsage(T.DynamicDrawUsage); tg.setAttribute('a0', this.t0); tg.setAttribute('a1', this.t1);
    this.tmesh = new T.Mesh(tg, new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, uniforms: { cA: { value: new T.Color(1, 0.62, 0.22) }, cB: { value: new T.Color(0.55, 1, 0.5) } }, side: T.DoubleSide,
      vertexShader: 'attribute vec4 a0,a1;varying vec2 q;varying float k;void main(){vec4 A=viewMatrix*vec4(a0.xyz,1.),B=viewMatrix*vec4(a1.xyz,1.);vec4 m=mix(A,B,position.x);vec2 d=normalize((B.xy/-B.z-A.xy/-A.z)+vec2(1e-5));float w=a0.w*max(1.,-m.z*.0022/a0.w);m.xy+=vec2(-d.y,d.x)*position.y*w;q=vec2(position.x,position.y);k=a1.w;gl_Position=projectionMatrix*m;}',
      fragmentShader: 'varying vec2 q;varying float k;uniform vec3 cA,cB;void main(){float e=1.-q.y*q.y;float a=e*smoothstep(0.,.25,q.x)*smoothstep(1.,.92,q.x);vec3 c=k>.5?cB:cA;gl_FragColor=vec4((c*5.+vec3(4.)*pow(e,6.)*q.x)*a,a);}',
    })); this.tmesh.frustumCulled = false; this.tmesh.renderOrder = 7; tg.instanceCount = 0; scene.add(this.tmesh);
    // solid debris and shell cases
    this.dm = Math.round(220 * q.fx); this.debris = new T.InstancedMesh(new T.BoxGeometry(1, 0.12, 0.7), new T.MeshStandardMaterial({ color: 0x5b5f50, roughness: 0.6, metalness: 0.4 }), this.dm); this.debris.frustumCulled = false; this.debris.castShadow = true; scene.add(this.debris);
    this.d = Array.from({ length: this.dm }, () => ({ t: 0 })); this.dh = 0; this.M = new T.Matrix4(); this.Q = new T.Quaternion(); this.E = new T.Euler(); this.V = new T.Vector3(); this.SC = new T.Vector3(); for (let i = 0; i < this.dm; i++) this.debris.setMatrixAt(i, this.M.makeScale(0, 0, 0));
    this.lights = [0, 1].map(() => { const l = new T.PointLight(0xffa050, 0, 500, 1.6); scene.add(l); return l; }); this.li = 0;
    this.rings = []; this.cam = new T.Vector3();
  }
  setSky(p) { this.mat.uniforms.lit.value.setHex(p.sun).lerp(new T.Color(1, 1, 1), 0.4).multiplyScalar(p.night ? 0.22 : 0.45 + p.amb * 0.55); }

  /** kind: 0 smoke, 1 fire, 2 glow, 3 splash */
  emit(kind, x, y, z, vx, vy, vz, ttl, s0, s1, r = 1, g = 1, b = 1, a = 1, drag = 1, grav = 0) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.life[i] = this.ttl[i] = ttl; this.s0[i] = s0; this.s1[i] = s1; this.rot[i] = this.r() * TAU; this.kind[i] = kind; this.col.set([r, g, b, a], i * 4); this.drag[i] = drag; this.grav[i] = grav;
  }
  smoke(x, y, z, vx, vy, vz, dark = 0.5, size = 1, ttl = 2.2) { const c = 0.62 - 0.56 * dark + this.r() * 0.05; this.emit(0, x, y, z, vx + (this.r() - 0.5) * 3, vy + (this.r() - 0.5) * 3 + 1, vz + (this.r() - 0.5) * 3, ttl * (0.75 + this.r() * 0.5), 0.8 * size, 5.5 * size, c, c, c, 0.32 + 0.4 * dark, 1.2); }
  flame(x, y, z, vx, vy, vz, size = 1, ttl = 0.35) { this.emit(1, x, y, z, vx + (this.r() - 0.5) * 4, vy + (this.r() - 0.5) * 4, vz + (this.r() - 0.5) * 4, ttl * (0.7 + this.r() * 0.6), size, size * 1.7, 1, 1, 1, 0.95, 1.5); }
  glow(x, y, z, size, r, g, b, ttl = 0.07) { this.emit(2, x, y, z, 0, 0, 0, ttl, size, size * 0.6, r, g, b, 1, 0); }
  explosion(x, y, z, size = 1, vx = 0, vy = 0, vz = 0) {
    const n = Math.round((14 + size * 9) * this.q.fx), R = () => this.r() * 2 - 1, k = Math.sqrt(size);
    this.glow(x, y, z, 24 * k, 5, 3, 1.5, 0.12); this.glow(x, y, z, 11 * k, 14, 11, 8, 0.2);
    for (let i = 0; i < n; i++) { const a = R() * 24 * k, b = R() * 24 * k, c = R() * 24 * k; this.emit(1, x + a * 0.05, y + b * 0.05, z + c * 0.05, vx * 0.5 + a, vy * 0.5 + b + 4, vz * 0.5 + c, 0.5 + this.r() * 0.75, 2.2 * k, 7.5 * k, 1, 1, 1, 1, 2.6); }
    for (let i = 0; i < n * 0.8; i++) { const c = 0.05 + this.r() * 0.1; this.emit(0, x + R() * 3 * k, y + R() * 3 * k, z + R() * 3 * k, vx * 0.3 + R() * 11 * k, vy * 0.2 + R() * 9 * k + 5, vz * 0.3 + R() * 11 * k, 2 + this.r() * 2.6, 3 * k, 13 * k, c, c, c, 0.72, 1.5, -1); }
    for (let i = 0; i < n; i++) this.emit(2, x, y, z, vx * 0.6 + R() * 75 * k, vy * 0.6 + R() * 75 * k, vz * 0.6 + R() * 75 * k, 0.6 + this.r() * 0.9, 0.5, 0.12, 8, 4.2, 1.2, 1, 0.8, 14);
    for (let i = 0; i < 5 + size * 5; i++) this.chunk(x, y, z, vx * 0.7 + R() * 32 * k, vy * 0.7 + R() * 32 * k + 8, vz * 0.7 + R() * 32 * k, 0.5 + this.r() * 1.5 * k);
    const l = this.lights[this.li++ % 2]; l.position.set(x, y, z); l.intensity = 26000 * k; l.color.setHex(0xffa050);
    if (Math.hypot(x - this.cam.x, y - this.cam.y, z - this.cam.z) < 2600) this.ring(x, y, z, 42 * k);
  }
  ring(x, y, z, size) { let r = this.rings.find((q) => q.t <= 0); if (!r) { if (this.rings.length > 8) return; const m = new T.Mesh(new T.RingGeometry(0.95, 1, 64), new T.MeshBasicMaterial({ color: 0xfff2d8, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false })); this.scene.add(m); r = { m }; this.rings.push(r); } r.t = 0.45; r.size = size; r.m.position.set(x, y, z); r.m.visible = true; }
  chunk(x, y, z, vx, vy, vz, s) { const d = this.d[this.dh++ % this.dm]; Object.assign(d, { x, y, z, vx, vy, vz, s, t: 3 + this.r() * 3, a: this.r() * 6, b: this.r() * 6, wa: (this.r() - 0.5) * 18, wb: (this.r() - 0.5) * 18, smoke: s > 1.1 }); }
  flak(x, y, z) { this.glow(x, y, z, 9, 9, 6, 3, 0.09); const R = () => this.r() * 2 - 1; for (let i = 0; i < 10 * this.q.fx; i++) { const c = 0.05 + this.r() * 0.06; this.emit(0, x + R() * 2, y + R() * 2, z + R() * 2, R() * 13, R() * 13, R() * 13, 2.6 + this.r() * 2.4, 2.6, 8.5, c, c, c, 0.8, 2.6, 0); } }
  splash(x, z, size = 1) { const R = () => this.r() * 2 - 1; for (let i = 0; i < 6 + 10 * size * this.q.fx; i++) this.emit(3, x + R() * size, 0.5, z + R() * size, R() * 5 * size, (9 + this.r() * 24) * Math.sqrt(size), R() * 5 * size, 0.8 + this.r() * 0.9 * Math.sqrt(size), 0.9 * size, 4.2 * size, 0.92, 0.97, 1, 0.75, 0.6, 26); }
  dust(x, y, z, size = 1) { const R = () => this.r() * 2 - 1; for (let i = 0; i < 4 + 8 * size * this.q.fx; i++) { const c = 0.38 + this.r() * 0.14; this.emit(0, x, y + 0.5, z, R() * 6 * size, (3 + this.r() * 12) * Math.sqrt(size), R() * 6 * size, 0.9 + this.r() * 1.2, 0.9 * size, 5 * size, c, c * 0.86, c * 0.64, 0.6, 1.8, 8); } }
  spark(x, y, z, n = 5, vx = 0, vy = 0, vz = 0) { for (let i = 0; i < n; i++) { const R = () => this.r() * 2 - 1; this.emit(2, x, y, z, vx + R() * 28, vy + R() * 28, vz + R() * 28, 0.16 + this.r() * 0.22, 0.42, 0.1, 9, 6, 2.4, 1, 1, 10); } }

  update(dt, cam) {
    this.cam.copy(cam); const { p, v, life, ttl, s0, s1, rot, kind, col, drag, grav } = this, A = this.a.array, B = this.b.array, C = this.c.array; const live = [];
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue; life[i] -= dt; if (life[i] <= 0) continue; const j = i * 3, k = Math.exp(-drag[i] * dt); v[j] *= k; v[j + 1] = v[j + 1] * k - grav[i] * dt; v[j + 2] *= k; p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      live.push([(p[j] - cam.x) ** 2 + (p[j + 1] - cam.y) ** 2 + (p[j + 2] - cam.z) ** 2, i]);
    }
    live.sort((a, b) => b[0] - a[0]);
    live.forEach(([, i], o) => { const j = i * 3, t = 1 - life[i] / ttl[i], o4 = o * 4, c4 = i * 4; A[o4] = p[j]; A[o4 + 1] = p[j + 1]; A[o4 + 2] = p[j + 2]; A[o4 + 3] = s0[i] + (s1[i] - s0[i]) * (1 - (1 - t) * (1 - t)); B[o4] = col[c4]; B[o4 + 1] = col[c4 + 1]; B[o4 + 2] = col[c4 + 2]; B[o4 + 3] = col[c4 + 3] * (kind[i] === 2 ? 1 - t : Math.min(1, t * 12) * (1 - t) ** (kind[i] === 1 ? 0.6 : 1.2)); C[o4] = kind[i]; C[o4 + 1] = rot[i] + t * (i % 2 ? 0.7 : -0.7); C[o4 + 2] = 1 - t; });
    for (const a of [this.a, this.b, this.c]) { a.clearUpdateRanges(); a.addUpdateRange(0, live.length * 4); a.needsUpdate = true; } this.mesh.geometry.instanceCount = live.length;
    for (let i = 0; i < this.dm; i++) {
      const d = this.d[i]; if (d.t <= 0) continue; d.t -= dt; d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.a += d.wa * dt; d.b += d.wb * dt; if (d.smoke && this.r() < dt * 22) this.smoke(d.x, d.y, d.z, 0, 0, 0, 0.8, 0.45, 1.1);
      this.SC.setScalar(d.t > 0 ? d.s : 0); this.debris.setMatrixAt(i, this.M.compose(this.V.set(d.x, d.y, d.z), this.Q.setFromEuler(this.E.set(d.a, d.b, 0)), this.SC));
    }
    this.debris.instanceMatrix.needsUpdate = true;
    for (const l of this.lights) l.intensity *= Math.exp(-dt * 7);
    for (const r of this.rings) if (r.t > 0) { r.t -= dt; const t = 1 - r.t / 0.45; r.m.scale.setScalar(4 + r.size * Math.sqrt(t)); r.m.material.opacity = 0.05 * (1 - t); r.m.lookAt(cam); if (r.t <= 0) r.m.visible = false; }
  }
  /** list of { x, y, z, vx, vy, vz, side, big } */
  tracers(list, stretch = 0.022) {
    const a = this.t0.array, b = this.t1.array; let n = 0;
    for (const t of list) { if (n >= this.tm) break; const o = n++ * 4, k = Math.min(stretch, t.age ?? 1); a[o] = t.x - t.vx * k; a[o + 1] = t.y - t.vy * k; a[o + 2] = t.z - t.vz * k; a[o + 3] = t.big ? 0.22 : 0.1; b[o] = t.x; b[o + 1] = t.y; b[o + 2] = t.z; b[o + 3] = t.side ? 1 : 0; }
    this.t0.needsUpdate = this.t1.needsUpdate = true; this.tmesh.geometry.instanceCount = n;
  }
}
export { rng };
