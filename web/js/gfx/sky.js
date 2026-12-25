// Sky, sun, atmosphere and clouds. All materials with fog share one
// analytic aerial perspective (a patched fog chunk), so distant land, sea
// and aircraft melt into the same sky.
import * as T from '../vendor/three.min.js';
import { TAU, clamp, fbm2, rng, smooth } from '../util.js';

// time of day: sun elevation/azimuth (degrees), colours (linear-ish hex), light
export const SKIES = {
  dawn: { el: 7, az: 80, zen: 0x24406e, hor: 0xd9b395, glow: 0xffb070, sun: 0xffb273, si: 3.2, amb: 0.62, fog: 1.25, expo: 1.0, cloud: 0xffd9bd, shade: 0x6c6f8d, sea: 0x1d3a47 },
  morning: { el: 28, az: 115, zen: 0x1f5aa6, hor: 0xbcd3e2, glow: 0xffe2b0, sun: 0xfff0d6, si: 4.2, amb: 0.85, fog: 1, expo: 0.95, cloud: 0xffffff, shade: 0x8b9cb4, sea: 0x14404f },
  noon: { el: 56, az: 170, zen: 0x174f9f, hor: 0xb4d0e4, glow: 0xfff3d8, sun: 0xfffaf0, si: 4.6, amb: 0.95, fog: 0.85, expo: 0.9, cloud: 0xffffff, shade: 0x93a6bd, sea: 0x124555 },
  afternoon: { el: 30, az: 245, zen: 0x215496, hor: 0xcfcdbd, glow: 0xffd48a, sun: 0xffe3b4, si: 4.2, amb: 0.8, fog: 1.1, expo: 0.95, cloud: 0xfff3de, shade: 0x8a90a8, sea: 0x173f4b },
  overcast: { el: 40, az: 200, zen: 0x7d8d9b, hor: 0xbac4c9, glow: 0xdadfe0, sun: 0xe6e9ea, si: 1.8, amb: 1.25, fog: 1.9, expo: 0.95, cloud: 0xdfe4e6, shade: 0x7f8b95, sea: 0x2a434a },
  dusk: { el: 4.5, az: 285, zen: 0x1c2a55, hor: 0xc98f74, glow: 0xff9a5a, sun: 0xffb284, si: 2.7, amb: 0.7, fog: 1.35, expo: 1.05, cloud: 0xffb48e, shade: 0x4e4a68, sea: 0x1c2c3a },
  night: { el: 34, az: 210, zen: 0x040a18, hor: 0x14233a, glow: 0x4a6288, sun: 0x9db8e8, si: 0.85, amb: 0.3, fog: 1.1, expo: 1.35, cloud: 0x7c8cab, shade: 0x141b2a, sea: 0x060f18, night: 1 },
};

/** Shared uniforms of the atmosphere. */
export const AIR = { uHor: { value: new T.Color() }, uZen: { value: new T.Color() }, uGlow: { value: new T.Color() }, uSun: { value: new T.Vector3(0, 1, 0) }, uFogK: { value: 1 }, uTime: { value: 0 }, uNight: { value: 0 } };
const SKYFN = `uniform vec3 uHor,uZen,uGlow,uSun;uniform float uFogK,uTime,uNight;
vec3 skyColor(vec3 d){float y=max(d.y,0.);float s=max(dot(d,uSun),0.);
vec3 c=mix(uHor,uZen,1.-exp(-y*3.4));c+=uGlow*(pow(s,6.)*.22+pow(s,48.)*.45)*(1.-y*.5);return c;}`;
let patched = false;
function patchFog() {
  if (patched) return; patched = true;
  T.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth;varying vec3 vFogW;\n#endif';
  T.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogDepth=-mvPosition.z;vFogW=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;\n#endif';
  T.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nvarying float vFogDepth;varying vec3 vFogW;uniform vec3 fogColor;uniform float fogDensity;\n' + SKYFN + '\n#endif';
  T.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{float fd=length(vFogW);vec3 dir=vFogW/max(fd,.001);float thick=exp(-max(cameraPosition.y+vFogW.y*.5,0.)/2600.);
float f=1.-exp(-pow(fd*fogDensity*uFogK*mix(.55,1.,thick),1.35));
gl_FragColor.rgb=mix(gl_FragColor.rgb,skyColor(normalize(vec3(dir.x,max(dir.y,.015),dir.z))),f);}
#endif`;
  // every built-in material gets the shared uniforms
  const orig = T.Material.prototype.onBeforeCompile;
  T.Material.prototype.onBeforeCompile = function (s, r) { Object.assign(s.uniforms, AIR); orig?.call(this, s, r); };
}
patchFog();
/** Adds the air uniforms in custom onBeforeCompile hooks. */
export function withAir(mat) { const f = mat.onBeforeCompile; mat.onBeforeCompile = function (s, r) { Object.assign(s.uniforms, AIR); f.call(this, s, r); }; return mat; }

function puffAtlas() { // four cloud puffs: density in alpha, self-shading in red
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N * 2; const g = c.getContext('2d'), im = g.createImageData(N * 2, N * 2);
  for (let k = 0; k < 4; k++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * 2 - 1, v = y / N * 2 - 1, r = Math.hypot(u, v), n = fbm2(x / 52 + k * 40, y / 52 + 7 * k, 5), n2 = fbm2(x / 60 + k * 40 + 0.3, y / 60 + 7 * k + 0.45, 3);
    const a = clamp((0.98 - r + (n - 0.55) * 1.5) * 1.35, 0, 1) * smooth(1, 0.72, r), i = ((y + (k >> 1) * N) * N * 2 + x + (k & 1) * N) * 4;
    const relief = clamp(0.6 + (fbm2(x / 60 + k * 40, y / 60 + 7 * k, 3) - n2) * 2.6 - v * 0.3, 0, 1);
    im.data[i] = relief * 255; im.data[i + 1] = n * 255; im.data[i + 2] = 0; im.data[i + 3] = Math.pow(a, 1.15) * 255;
  }
  g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.premultiplyAlpha = false; t.generateMipmaps = true; return t;
}
let atlas;

export class Sky {
  constructor(scene, renderer, q) {
    this.scene = scene; this.r = renderer; this.q = q; scene.fog = new T.FogExp2(0xffffff, 1 / 15500);
    this.dome = new T.Mesh(new T.SphereGeometry(1, 48, 32), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false, uniforms: { ...AIR, uCir: { value: 0.5 }, uOff: { value: 1 } },
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 d;uniform float uCir,uOff;${SKYFN}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.07+vec2(1.7,9.2);a*=.5;}return s;}
void main(){vec3 v=normalize(d);vec3 c=skyColor(vec3(v.x,max(v.y,.0),v.z));float s=max(dot(v,uSun),0.);
if(v.y>.01){vec2 p=v.xz/(v.y+.12);float ci=smoothstep(.48,.95,fb(p*vec2(1.1,2.6)+uTime*.004)+.18*fb(p*9.))*uCir*smoothstep(.02,.25,v.y);
c=mix(c,mix(uHor*1.05,vec3(1.)*max(uGlow.r,.12),.45)+uGlow*pow(s,10.)*.6,ci*.6);
if(uNight>.5){vec2 q=v.xz/(v.y+.35)*170.;vec2 id=floor(q);float st=step(.988,h(id))*smoothstep(.45,.0,length(fract(q)-.5));c+=st*(.5+.5*sin(uTime*3.+h(id)*50.))*vec3(.8,.9,1.)*(1.-ci);}}
float disc=smoothstep(.99955,.99985,s);c+=mix(uGlow*22.,vec3(2.2,2.3,2.6),uNight)*disc*uOff;
if(uNight>.5&&disc>0.)c*=.75+.35*n(v.xy*400.);
gl_FragColor=vec4(c,1.);}`,
    }));
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; scene.add(this.dome);
    this.sun = new T.DirectionalLight(0xffffff, 3); this.sun.castShadow = q.shadow > 0; this.hemi = new T.HemisphereLight(0xffffff, 0x445533, 1);
    if (q.shadow) { this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 2; }
    scene.add(this.sun, this.sun.target, this.hemi); this.setShadowBox(70);
    this.pm = new T.PMREMGenerator(renderer);
  }
  setShadowBox(s) { const c = this.sun.shadow.camera; Object.assign(c, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 900 }); c.updateProjectionMatrix(); this.box = s; }

  set(name, { clouds = 0.5, base = 1100, seed = 1, spread = 1 } = {}) {
    const p = this.p = SKIES[name] || SKIES.noon, el = p.el / 57.3, az = p.az / 57.3; this.name = name;
    this.dir = AIR.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    AIR.uHor.value.setHex(p.hor); AIR.uZen.value.setHex(p.zen); AIR.uGlow.value.setHex(p.glow); AIR.uFogK.value = p.fog; AIR.uNight.value = p.night || 0;
    this.sun.color.setHex(p.sun); this.sun.intensity = p.si; this.hemi.color.setHex(p.hor).lerp(new T.Color(p.zen), 0.35); this.hemi.color.lerp(new T.Color(1, 1, 1).multiplyScalar(this.hemi.color.g), 0.45); this.hemi.groundColor.setHex(0x5a6048).multiplyScalar(p.night ? 0.12 : 0.8); this.hemi.intensity = p.amb * 0.9;
    const env = new T.Scene(), d = new T.Mesh(this.dome.geometry, this.dome.material); env.add(d); this.dome.material.uniforms.uOff.value = 0;
    this.scene.environment?.dispose?.(); this.envRT?.dispose(); this.envRT = this.pm.fromScene(env, 0.02, 0.1, 10); this.dome.material.uniforms.uOff.value = 1;
    this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = p.night ? 0.5 : 0.62;
    this.buildClouds(p, clouds, base, seed, spread);
  }

  buildClouds(p, amount, base, seed, spread) {
    if (this.clouds) { this.scene.remove(this.clouds); this.clouds.geometry.dispose(); this.clouds.material.dispose(); this.clouds = null; }
    const count = Math.round(78 * amount * this.q.clouds); this.D = 26000 * spread; if (!count) return;
    const r = rng(seed * 131 + 5), puffs = [];
    for (let i = 0; i < count; i++) {
      const x = (r() - 0.5) * this.D, z = (r() - 0.5) * this.D, w = 380 + r() * 900, hgt = w * (0.32 + r() * 0.4), y = base + r() * base * 0.22, n = 14 + Math.floor(r() * 16);
      for (let k = 0; k < n; k++) {
        const a = r() * TAU, q = Math.sqrt(r()), t = r(), up = t * t * (1 - q * 0.8) * (r() < 0.45 ? 0.15 : 1);
        puffs.push({ cx: x, cz: z, ox: Math.cos(a) * q * w, oy: y + up * hgt, oz: Math.sin(a) * q * w * 0.75, s: (0.34 + 0.3 * r()) * w * (1 - 0.35 * q), l: clamp(0.25 + up * 0.9 + (Math.cos(a) * this.dir.x + Math.sin(a) * this.dir.z) * q * 0.45, 0, 1), k: Math.floor(r() * 4), rot: r() * TAU });
      }
    }
    this.puffs = puffs; this.order = puffs.map((_, i) => i); this.key = new Float32Array(puffs.length);
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aP = new T.InstancedBufferAttribute(new Float32Array(puffs.length * 4), 4); this.aQ = new T.InstancedBufferAttribute(new Float32Array(puffs.length * 4), 4); this.aP.setUsage(T.DynamicDrawUsage); this.aQ.setUsage(T.DynamicDrawUsage);
    g.setAttribute('aP', this.aP); g.setAttribute('aQ', this.aQ); g.instanceCount = puffs.length;
    atlas ||= puffAtlas();
    const m = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, toneMapped: false, uniforms: { ...AIR, t: { value: atlas }, cLit: { value: new T.Color(p.cloud).multiplyScalar(p.night ? 0.14 : 0.95 * Math.min(1.35, p.si / 3.1)) }, cDark: { value: new T.Color(p.shade).multiplyScalar(p.night ? 0.5 : 0.9) }, dens: { value: 1 / 15500 } },
      vertexShader: `attribute vec4 aP,aQ;varying vec2 vU;varying vec4 vQ;varying vec3 vW;varying float vF;varying vec2 vC;
void main(){float c=cos(aQ.y),s=sin(aQ.y);vec2 q=mat2(c,s,-s,c)*position.xy;vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),U=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
vec3 w=aP.xyz+(R*q.x+U*q.y)*aP.w;vU=(position.xy*.5+.5)*.5+vec2(mod(aQ.x,2.),floor(aQ.x/2.))*.5;vQ=aQ;vW=w-cameraPosition;vC=q;vF=smoothstep(aP.w*.15,aP.w*1.1,length(aP.xyz-cameraPosition));gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: `varying vec2 vU;varying vec4 vQ;varying vec3 vW;varying float vF;varying vec2 vC;uniform sampler2D t;uniform vec3 cLit,cDark;uniform float dens;${SKYFN}
void main(){vec4 a=texture2D(t,vU);float al=a.a*vF*.86;if(al<.004)discard;vec3 d=normalize(vW);float s=max(dot(d,uSun),0.);
float l=clamp(vQ.z*.8+(a.r-.5)*.62+vC.y*.2+.13,0.,1.);l=l*l*(3.-2.*l);
vec3 c=mix(cDark,cLit,l);c+=uGlow*pow(s,7.)*(1.-a.a*.6)*.9;            // silver lining
float f=1.-exp(-pow(length(vW)*dens*uFogK*.62,1.35));c=mix(c,skyColor(normalize(vec3(d.x,max(d.y,.03),d.z))),f);
gl_FragColor=vec4(c,al);}`,
    });
    this.clouds = new T.Mesh(g, m); this.clouds.frustumCulled = false; this.clouds.renderOrder = 5; this.scene.add(this.clouds); this.tick = 0; this.last = null;
  }

  update(dt, cam, focus) {
    AIR.uTime.value += dt;
    const s = this.sun, snap = this.box * 2 / (this.q.shadow || 1024) * 4, f = focus || cam;
    s.target.position.set(Math.round(f.x / snap) * snap, Math.round(f.y / snap) * snap, Math.round(f.z / snap) * snap); s.position.copy(this.dir).multiplyScalar(450).add(s.target.position); s.target.updateMatrixWorld();
    if (!this.clouds) return;
    // wrap the cloud field round the camera, sort back to front now and then
    if (this.tick-- <= 0) {
      this.tick = 9; const D = this.D, wr = (v, c) => c + ((((v - c) % D) + D * 1.5) % D) - D / 2, p = this.puffs, k = this.key;
      const X = this.X ||= []; for (let i = 0; i < p.length; i++) { const q = p[i], x = wr(q.cx, cam.x) + q.ox, z = wr(q.cz, cam.z) + q.oz; X[i] = [x, z]; k[i] = (x - cam.x) ** 2 + (q.oy - cam.y) ** 2 + (z - cam.z) ** 2; }
      this.order.sort((a, b) => k[b] - k[a]);
      const A = this.aP.array, Q = this.aQ.array;
      this.order.forEach((i, j) => { const q = p[i]; A[j * 4] = X[i][0]; A[j * 4 + 1] = q.oy; A[j * 4 + 2] = X[i][1]; A[j * 4 + 3] = q.s; Q[j * 4] = q.k; Q[j * 4 + 1] = q.rot; Q[j * 4 + 2] = q.l; });
      this.aP.needsUpdate = this.aQ.needsUpdate = true;
    }
  }
  /** Sun position on screen for the light shafts. */
  sunOnScreen(camera) {
    const v = this.v ||= new T.Vector3(); v.copy(this.dir).multiplyScalar(1000).add(camera.position).project(camera);
    if (v.z > 1 || this.p.night) return null; const o = Math.max(Math.abs(v.x), Math.abs(v.y));
    return { x: v.x * 0.5 + 0.5, y: v.y * 0.5 + 0.5, k: 0.5 * smooth(1.5, 0.8, o) };
  }
}
export { SKYFN };
