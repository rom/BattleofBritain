// The cast: loads the baked sculptures (tools/characters) and animates them.
// Busts talk, blink, look round and breathe; figures walk, run and wave.
import * as T from '../vendor/three.min.js';

const cache = new Map();
/** Loads assets/people/NAME.bin.gz once; resolves to { header, geo[] }. */
export function loadPerson(name) {
  if (!cache.has(name)) cache.set(name, fetch(new URL(`../../assets/people/${name}.bin.gz`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(name); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then(parse));
  return cache.get(name);
}
function parse(buf) {
  const n = new DataView(buf).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let o = 4 + n;
  const take = (C, len) => { const a = new C(buf, o, len); o += Math.ceil(a.byteLength / 4) * 4; return a; };
  const geo = header.meshes.map((m) => {
    const q = take(Uint16Array, m.verts * 3), g = new T.BufferGeometry(), p = new Float32Array(m.verts * 3);
    for (let i = 0; i < p.length; i++) p[i] = m.min[i % 3] + q[i] / 65535 * (m.max[i % 3] - m.min[i % 3]);
    g.setAttribute('position', new T.BufferAttribute(p, 3));
    g.setAttribute('normal', new T.BufferAttribute(take(Int8Array, m.verts * 4), 4, true));
    g.setAttribute('tone', new T.BufferAttribute(take(Uint8Array, m.verts * 4), 4, true));
    g.setAttribute('surf', new T.BufferAttribute(take(Uint8Array, m.verts * 4), 4, false));
    if (m.skinned) {
      g.setAttribute('skinIndex', new T.BufferAttribute(take(Uint8Array, m.verts * 4), 4, false));
      g.setAttribute('skinWeight', new T.BufferAttribute(take(Uint8Array, m.verts * 4), 4, true));
    } else g.setAttribute('morphw', new T.BufferAttribute(take(Uint8Array, m.verts * 4), 4, true));
    const d = take(Int32Array, m.index), idx = new Uint32Array(m.index);
    let v = 0; for (let i = 0; i < idx.length; i++) idx[i] = v += d[i];
    g.setIndex(new T.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  });
  return { header, geo };
}

const NOISE = `
float bh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float bn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(bh(i),bh(i+vec3(1,0,0)),f.x),mix(bh(i+vec3(0,1,0)),bh(i+vec3(1,1,0)),f.x),f.y),mix(mix(bh(i+vec3(0,0,1)),bh(i+vec3(1,0,1)),f.x),mix(bh(i+vec3(0,1,1)),bh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float relief(vec3 p,float k){
 if(k<.5)return 0.;
 if(k<1.5)return bn(p*30.)*.0022+bn(p*70.)*.0014;                      // skin pores
 if(k<2.5)return sin(p.x*95.+bn(p*4.)*7.)*.004+bn(p*vec3(60.,8.,20.))*.007; // hair strands
 if(k<3.5){float a=abs(bn(p*13.)-.5)*2.;return (1.-a*a)*-.006+bn(p*46.)*.003;}  // leather grain
 if(k<4.5)return bn(p*22.)*.03+bn(p*48.)*.016;                        // fleece
 if(k<5.5)return (sin(p.x*260.+p.z*90.)*sin(p.y*260.))*.0007+bn(p*7.)*.004;     // woven cloth
 return abs(sin(p.x*70.+p.z*40.+p.y*30.))*.004+bn(p*40.)*.004;                  // knitwear
}`;

/** PBR material that reads the baked attributes and adds procedural relief. */
export function personMaterial({ head = false } = {}) {
  const u = { uJaw: { value: 0 }, uBrow: { value: 0 }, uSmile: { value: 0.6 }, uHead: { value: new T.Matrix3() } };
  const m = new T.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.userData.u = u;
  m.customProgramCacheKey = () => 'person' + head;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 tone;attribute vec4 surf;varying vec4 vTone;varying vec3 vSurf;varying vec3 vObj;
${head ? 'attribute vec4 morphw;uniform float uJaw,uBrow,uSmile;uniform mat3 uHead;' : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
${head ? 'float hw=smoothstep(-1.62,-.95,position.y);objectNormal=normalize(mix(objectNormal,uHead*objectNormal,hw));' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vTone=tone;vSurf=surf.xyz;vObj=position;
${head ? `float ja=uJaw*.05*morphw.x;vec3 jp=transformed-vec3(0.,-.12,-.1);transformed=vec3(0.,-.12,-.1)+vec3(jp.x,jp.y*cos(ja)-jp.z*sin(ja),jp.y*sin(ja)+jp.z*cos(ja));
transformed.y+=morphw.y*uBrow*.07+morphw.z*.108*(1.-uJaw);
if(position.z>.45){float cx=abs(position.x)-.25,cy=position.y+.62;float cm=exp(-(cx*cx+cy*cy)/.012)*uSmile;transformed.y+=cm*.05;transformed.x+=sign(position.x)*cm*.02;}
vec3 hv=vec3(0.,-1.35,-.28);transformed=mix(transformed,uHead*(transformed-hv)+hv,smoothstep(-1.62,-.95,position.y));` : ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vTone;varying vec3 vSurf;varying vec3 vObj;${NOISE}`)
      .replace('#include <color_fragment>', `vec3 tl=pow(vTone.rgb,vec3(2.2));float bk=floor(vSurf.z+.5);
diffuseColor.rgb=tl*mix(.35,1.,vTone.a);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vSurf.x/255.+(bn(vObj*18.)-.5)*.18,.08,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.y/255.;')
      .replace('#include <normal_fragment_maps>', `{vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition);
float fade=clamp(1.6-length(fwidth(vObj))*28.,0.,1.);
if(fade>0.){float r0=relief(vObj,bk);float hx=relief(vObj+dFdx(vObj),bk)-r0,hy=relief(vObj+dFdy(vObj),bk)-r0;
float sc=length(dpx)/max(length(dFdx(vObj)),1e-6);hx*=sc*fade;hy*=sc*fade;
vec3 R1=cross(dpy,normal),R2=cross(normal,dpx);float det=dot(dpx,R1);
normal=normalize(abs(det)*normal-sign(det)*(hx*R1+hy*R2));}}`)
      .replace('#include <opaque_fragment>', `if(bk>.5&&bk<1.5){ // light bleeding through skin
float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
outgoingLight+=tl*vec3(.34,.075,.04)*pow(1.-nv,2.)*vTone.a*(.25+dot(outgoingLight,vec3(.33)));}
if(bk>3.5&&bk<4.5){float nv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);outgoingLight+=tl*pow(1.-nv,2.5)*.35*dot(outgoingLight,vec3(.5));}
outgoingLight=clamp(outgoingLight,vec3(0.),vec3(bk>4.5||bk<.5?2.6:.95));if(!(outgoingLight.r>=0.))outgoingLight=vec3(0.);
#include <opaque_fragment>`);
  };
  return m;
}

const EYE = { x: 0.325, y: 0.03, z: 0.63, r: 0.165 };
let irisCache = new Map();
function irisTexture(color) {
  if (irisCache.has(color)) return irisCache.get(color);
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#e9e1da'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) { // veins
    const a = Math.random() * 6.3; g.strokeStyle = `rgba(190,60,50,${0.08 + Math.random() * 0.12})`; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(128 + Math.cos(a) * 125, 128 + Math.sin(a) * 125); g.lineTo(128 + Math.cos(a + 0.1) * 72, 128 + Math.sin(a + 0.1) * 72); g.stroke();
  }
  const col = new T.Color(color), css = (k) => `rgb(${[col.r, col.g, col.b].map((v) => Math.min(255, Math.pow(v, 1 / 2.2) * 255 * k) | 0).join()})`;
  const gr = g.createRadialGradient(128, 128, 14, 128, 128, 56); gr.addColorStop(0, css(1.25)); gr.addColorStop(0.7, css(0.95)); gr.addColorStop(1, '#1b1d20');
  g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 56, 0, 7); g.fill();
  for (let i = 0; i < 150; i++) { const a = i / 150 * 6.283; g.strokeStyle = `rgba(255,255,255,${Math.random() * 0.22})`; g.beginPath(); g.moveTo(128 + Math.cos(a) * 22, 128 + Math.sin(a) * 22); g.lineTo(128 + Math.cos(a) * (40 + Math.random() * 12), 128 + Math.sin(a) * (40 + Math.random() * 12)); g.stroke(); }
  g.fillStyle = '#050505'; g.beginPath(); g.arc(128, 128, 21, 0, 7); g.fill();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; irisCache.set(color, t); return t;
}
function eyes(header, group) {
  // the iris texture is projected along z onto a sphere
  const g = new T.SphereGeometry(EYE.r, 40, 28), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / EYE.r * 0.5, p.getZ(i) > 0 ? 0.5 + p.getY(i) / EYE.r * 0.5 : 0.02);
  const mat = new T.MeshPhysicalMaterial({ map: irisTexture(header.eye), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.8 });
  const sk = new T.Color(header.skin).multiplyScalar(0.72); sk.g *= 0.88; sk.b *= 0.84;
  const lidMat = new T.MeshStandardMaterial({ color: sk, roughness: 0.5, side: T.DoubleSide });
  const lash = new T.MeshStandardMaterial({ color: 0x1a120e, roughness: 0.8 });
  const lidGeo = new T.SphereGeometry(EYE.r + 0.011, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const lashGeo = new T.TorusGeometry(EYE.r + 0.013, header.female ? 0.0125 : 0.0065, 6, 36, Math.PI);
  const out = [];
  for (const s of [-1, 1]) {
    const e = new T.Mesh(g, mat); e.position.set(s * EYE.x, EYE.y, EYE.z); group.add(e);
    const up = new T.Group(), low = new T.Group();
    up.add(new T.Mesh(lidGeo, lidMat)); const l = new T.Mesh(lashGeo, lash); l.rotation.x = Math.PI / 2; up.add(l);
    const lm = new T.Mesh(lidGeo, lidMat); lm.rotation.z = Math.PI; low.add(lm); low.rotation.x = 0.42;
    up.rotation.x = -0.29;
    for (const q of [up, low]) { q.position.copy(e.position); group.add(q); }
    out.push([e, up]);
  }
  return out;
}

/** An animated head and shoulders portrait. 1 unit = 10 cm. */
export async function makeBust(name) {
  const { header, geo } = await loadPerson(name);
  const root = new T.Group(), rig = new T.Group(), mat = personMaterial({ head: true }), cloth = personMaterial();
  const head = new T.Mesh(geo[0], mat), torso = new T.Mesh(geo[1], cloth);
  for (const m of [head, torso]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; root.add(m); }
  torso.position.y = 0.3; // closes the neck
  root.add(rig); rig.position.set(0, -1.35, -0.28);
  const inner = new T.Group(); inner.position.set(0, 1.35, 0.28); rig.add(inner);
  const eye = eyes(header, inner);
  if (header.goggles) {
    const glass = new T.MeshPhysicalMaterial({ color: 0x8fa6a0, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.38, clearcoat: 1, envMapIntensity: 1.6 });
    for (const s of [-1, 1]) {
      const l = new T.Mesh(new T.SphereGeometry(1, 28, 10, 0, 7, 0, 0.9), glass);
      l.scale.set(0.3, 0.1, 0.22); const o = new T.Group(); l.rotation.x = Math.PI / 2; l.position.set(s * 0.31, 0, 0.03); o.add(l);
      o.position.set(0, 0.8, 0.79); o.rotation.x = -0.62; inner.add(o);
    }
  }
  const u = mat.userData.u, eul = new T.Euler(), m4 = new T.Matrix4();
  const st = { blink: 1 + Math.random() * 2, bt: 9, look: [0, 0], lt: 0, jaw: 0, talk: 0, yaw: 0, pitch: 0, gx: 0, gy: 0 };
  return {
    root, name, header,
    /** level 0..1 drives the mouth; negative keeps the built-in chatter off */
    set smile(v) { u.uSmile.value = v; }, set talking(v) { st.talk = v; }, get talking() { return st.talk; },
    /** keeps the mouth at a fixed opening (used to paint the radio portraits) */
    set jaw(v) { st.hold = v; },
    update(dt, t) {
      st.blink -= dt; if (st.blink < 0) { st.blink = 1.5 + Math.random() * 4; st.bt = 0; }
      st.bt += dt; const b = st.bt < 0.16 ? Math.sin(st.bt / 0.16 * Math.PI) : 0;
      st.lt -= dt; if (st.lt < 0) { st.lt = 0.7 + Math.random() * 2.4; st.look = [(Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.22]; }
      st.gx += (st.look[0] - st.gx) * Math.min(1, dt * 14); st.gy += (st.look[1] - st.gy) * Math.min(1, dt * 14);
      const chat = st.talk * Math.max(0, 0.5 + 0.55 * Math.sin(t * 17.3) * Math.sin(t * 7.1 + 1) + 0.35 * Math.sin(t * 29));
      st.jaw += (Math.min(1, chat) - st.jaw) * Math.min(1, dt * 22);
      u.uJaw.value = st.hold ?? st.jaw; u.uBrow.value = Math.sin(t * 0.9) * 0.25 + st.talk * 0.6 * Math.max(0, Math.sin(t * 2.3));
      st.yaw += (Math.sin(t * 0.43) * 0.13 + st.gx * 0.3 - st.yaw) * Math.min(1, dt * 3);
      st.pitch += (Math.sin(t * 0.61) * 0.03 + st.talk * 0.05 * Math.sin(t * 5.3) - st.pitch) * Math.min(1, dt * 6);
      eul.set(st.pitch, st.yaw, Math.sin(t * 0.37) * 0.035); rig.setRotationFromEuler(eul);
      u.uHead.value.setFromMatrix4(m4.makeRotationFromEuler(eul));
      for (const [e, lid] of eye) { e.rotation.set(-st.gy, st.gx, 0); lid.rotation.x = -0.29 + b * 0.78 - st.gy * 0.7; }
      const br = Math.sin(t * 1.4) * 0.006; torso.scale.set(1 + br, 1, 1 + br * 1.6);
    },
    dispose() { mat.dispose(); cloth.dispose(); },
  };
}

/** Full figure in metres (feet at the origin, looking along +z). */
export async function makeFigure(body, person, { detail = 0 } = {}) {
  const [B, P] = await Promise.all([loadPerson(body), loadPerson(person)]);
  const root = new T.Group(), bones = [];
  B.header.bones.forEach(([n, parent, x, y, z]) => {
    const b = new T.Bone(); b.name = n;
    const pp = parent >= 0 ? B.header.bones[parent] : [0, 0, 0, 0, 0];
    b.position.set(x - pp[2], y - pp[3], z - pp[4]); bones.push(b); if (parent >= 0) bones[parent].add(b);
  });
  const mesh = new T.SkinnedMesh(B.geo[0], personMaterial()); mesh.add(bones[0]);
  mesh.bind(new T.Skeleton(bones)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const hm = personMaterial({ head: true }), head = new T.Mesh(P.geo[detail ? 0 : 2], hm); head.castShadow = true; head.frustumCulled = false;
  const hg = new T.Group(); hg.position.set(0, 1.62, 0.12); hg.add(head); eyes(P.header, hg); bones[3].add(hg);
  root.add(mesh); mesh.scale.setScalar(0.1);
  const b = Object.fromEntries(bones.map((x) => [x.name, x])), y0 = b.hips.position.y, L1 = -b.shinL.position.y, L2 = -b.footL.position.y;
  const pose = (n, x, y = 0, z = 0) => b[n].rotation.set(x, y, z);
  return {
    root, bones: b,
    /** anim: idle | walk | run | wave | point | hips | talk | cheer */
    update(t, anim = 'idle', ph = 0) {
      const run = anim === 'run', walk = anim === 'walk' || run;
      const w = (run ? 11 : 5.6) * t + ph, s = Math.sin(w), A = run ? 0.95 : 0.5;
      if (walk) {
const c = Math.cos(w), lean = run ? 0.2 : 0.05, tl = -s * A - (run ? 0.25 : 0), tr = s * A - (run ? 0.25 : 0), kl = Math.max(0, c) * (run ? 1.75 : 0.9) + 0.12, kr = Math.max(0, -c) * (run ? 1.75 : 0.9) + 0.12;
        // the hips follow the lower foot, so that the stride meets the ground
        const drop = (h, k) => L1 * Math.cos(h + lean) + L2 * Math.cos(h + lean + k); b.hips.position.y = y0 - (L1 + L2 - Math.max(drop(tl, kl), drop(tr, kr))) + (run ? 0.55 * s * s : 0);
        pose('hips', run ? 0.2 : 0.05, s * 0.12); pose('chest', 0.02, -s * 0.24); pose('head', run ? -0.16 : 0, s * 0.1);
        pose('thighL', -s * A - (run ? 0.25 : 0)); pose('thighR', s * A - (run ? 0.25 : 0));
        pose('shinL', Math.max(0, Math.cos(w)) * (run ? 1.75 : 0.9) + 0.12); pose('shinR', Math.max(0, -Math.cos(w)) * (run ? 1.75 : 0.9) + 0.12);
        pose('footL', s * 0.35); pose('footR', -s * 0.35);
        pose('armL', s * A * 0.9, 0, -0.18); pose('armR', -s * A * 0.9, 0, 0.18);
        pose('foreL', run ? -1.5 : -0.3); pose('foreR', run ? -1.5 : -0.3);
      } else {
        const q = Math.sin(t * 1.3 + ph), side = Math.sin(ph * 5 + Math.floor((t + ph * 3) / 7)) > 0 ? 1 : -1; this.lean = (this.lean ?? side) + (side - (this.lean ?? side)) * 0.04; const k = this.lean, br = 0.025 * Math.sin(t * 1.7 + ph);
        // weight on one leg, the other knee slack
        b.hips.position.y = y0 - 0.07 * Math.abs(k); pose('hips', 0, q * 0.03, 0.05 * k + 0.01 * q); pose('chest', br, 0.06 * Math.sin(t * 0.5 + ph) - 0.05 * k, -0.07 * k); pose('head', 0.03 + 0.05 * Math.sin(t * 0.7 + ph), 0.35 * Math.sin(t * 0.4 + ph), 0.05 * k);
        const sl = Math.max(0, k), sr = Math.max(0, -k); pose('thighL', -0.2 * sr, 0.12, 0.07 - 0.05 * k); pose('thighR', -0.2 * sl, -0.12, -0.07 - 0.05 * k); pose('shinL', 0.04 + 0.34 * sr); pose('shinR', 0.04 + 0.34 * sl); pose('footL', -0.12 * sr); pose('footR', -0.12 * sl);
        pose('armL', 0.08 + br, 0, -0.2); pose('foreL', -0.35 - 0.06 * q); pose('armR', 0.02 - br, 0, 0.2); pose('foreR', -0.3 + 0.06 * q);
        if (anim === 'wave' || anim === 'cheer') { pose('armR', 0, 0, -2.5 + 0.1 * q); pose('foreR', 0, 0, -0.5 + 0.55 * Math.sin(t * 7 + ph)); if (anim === 'cheer') { pose('armL', 0, 0, 2.6 - 0.1 * q); pose('foreL', 0, 0, 0.4 + 0.3 * Math.sin(t * 7.6 + ph)); pose('head', -0.2, 0.1 * q); } }
        else if (anim === 'point') { pose('armR', -1.45, 0, 0.1); pose('foreR', -0.1); }
        else if (anim === 'hips') { pose('armL', 0.35, 0, 0.3); pose('foreL', -0.35, 0, -1.65); pose('armR', 0.35, 0, -0.3); pose('foreR', -0.35, 0, 1.65); }
        else if (anim === 'talk') { pose('armR', -0.5 + 0.18 * Math.sin(t * 2.3), 0, 0.25); pose('foreR', -1.25 + 0.35 * Math.sin(t * 3.1), 0, -0.2); pose('head', 0.05 * Math.sin(t * 3), 0.5 + 0.1 * q); }
      }
    },
  };
}
