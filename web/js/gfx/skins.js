// Paint for the aircraft: camouflage, national markings, codes, panel lines,
// rivets and weathering drawn on canvases and projected by a shader from
// above, below and the sides, so that any shape can wear it without UVs.
import * as T from '../vendor/three.min.js';
import { TAU, clamp, noise2, rng } from '../util.js';

const RAF = { earth: '#6f5b3e', green: '#454d34', sky: '#b3c0a4', grey: '#9aa3a0' };
const LW = { g71: '#434f3b', g70: '#333d31', g02: '#7d8471', blue: '#8eaab4', yellow: '#dfae22' };
const cache = new Map();
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };

/** px per metre and size of the plan view (square) and side view textures. */
const PLAN = 1536, SIDE = 2048;

function roundel(g, x, y, r, kind) {
  const rings = kind === 'B' ? [['#1d2d55', 1], ['#8e2424', 0.42]] : kind === 'A1' ? [['#d9a92a', 1], ['#1d2d55', 0.86], ['#e8e4da', 0.6], ['#9a2626', 0.33]] : [['#1d2d55', 1], ['#e8e4da', 0.68], ['#9a2626', 0.36]];
  for (const [c, k] of rings) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r * k, 0, TAU); g.fill(); }
}
function cross(g, x, y, r) { // Balkenkreuz
  const bar = (w, l, c) => { g.fillStyle = c; g.fillRect(x - l, y - w, l * 2, w * 2); g.fillRect(x - w, y - l, w * 2, l * 2); };
  bar(r * 0.42, r, '#17191a'); bar(r * 0.38, r, '#ece9df'); bar(r * 0.21, r, '#17191a');
}
function grime(g, w, h, r, n, a = 0.05) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, q = 6 + r() * 70, d = r() < 0.6; const gr = g.createRadialGradient(x, y, 0, x, y, q);
    gr.addColorStop(0, d ? `rgba(20,16,10,${a * (0.4 + r())})` : `rgba(235,230,210,${a * 0.7 * r()})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - q, y - q, q * 2, q * 2);
  }
}
function blob(g, r, x, y, w, h, n = 9) { // soft-edged camouflage patch
  const pts = Array.from({ length: n }, (_, i) => { const a = i / n * TAU, k = 0.7 + r() * 0.6; return [x + Math.cos(a) * w * k, y + Math.sin(a) * h * k]; });
  g.beginPath(); pts.forEach((p, i) => { const q = pts[(i + 1) % n], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; i ? g.quadraticCurveTo(p[0], p[1], m[0], m[1]) : (g.moveTo(...[(pts[n - 1][0] + p[0]) / 2, (pts[n - 1][1] + p[1]) / 2]), g.quadraticCurveTo(p[0], p[1], m[0], m[1])); }); g.fill();
}

function draw(type, spec, o) {
  const raf = spec.side === 'raf', r = rng(977 + (o.seed || 0) * 31 + type.length * 7), big = !!spec.big, fighter = type === 'bf109' || type === 'bf110';
  const half = spec.span / 2 + 0.2, len = spec.fuse[spec.fuse.length - 1][0] + 0.8, front = spec.big ? 5.8 : 4.4;
  const ext = Math.max(half * 2, len + front), k = PLAN / ext; // plan view: x -> right, z -> down
  const X = (x) => (x + ext / 2) * k, Z = (z) => (z + front) * k;
  const [top, t] = canvas(PLAN, PLAN), [bot, b] = canvas(PLAN, PLAN), [det, d] = canvas(PLAN, PLAN), [det2, d2] = canvas(PLAN, PLAN);
  // --- plan camouflage
  const ink = o.boss ? { a: raf ? '#5a1b1b' : '#8e1a1a', b: raf ? '#2f1512' : '#1d1b1b' } : null;
  t.fillStyle = ink ? ink.a : raf ? RAF.earth : fighter ? LW.g02 : LW.g71; t.fillRect(0, 0, PLAN, PLAN);
  t.fillStyle = ink ? ink.b : raf ? RAF.green : fighter ? LW.g71 : LW.g70;
  if (raf) { t.filter = 'blur(2px)'; for (let i = 0; i < 13; i++) blob(t, r, r() * PLAN, (i + 0.5) / 13 * PLAN * 0.95, PLAN * (0.1 + r() * 0.1), PLAN * (0.05 + r() * 0.05), 8); t.filter = 'none'; }
  else for (let i = 0; i < 11; i++) { // splinter pattern
    const cx = r() * PLAN, cy = (i + 0.3) / 11 * PLAN, w = PLAN * (0.1 + r() * 0.14), h = PLAN * (0.04 + r() * 0.07); t.beginPath();
    t.moveTo(cx - w, cy - h * r()); t.lineTo(cx - w * 0.2, cy - h); t.lineTo(cx + w, cy - h * 0.4 * r()); t.lineTo(cx + w * 0.7, cy + h); t.lineTo(cx - w * 0.5, cy + h * 0.8); t.fill();
  }
  b.fillStyle = raf ? RAF.sky : LW.blue; b.fillRect(0, 0, PLAN, PLAN);
  if (raf && o.seed % 3 === 2) { b.fillStyle = '#1b1c1d'; b.fillRect(0, 0, PLAN / 2, PLAN); }
  // --- markings on the wings
  const wx = half * 0.72, wz = big ? 1.0 : 0.62, R = raf ? 0.66 : big ? 0.95 : 0.55;
  for (const s of [-1, 1]) {
    if (raf) { roundel(t, X(s * wx), Z(wz), R * k, 'B'); roundel(b, X(s * wx), Z(wz), R * 0.85 * k, 'A'); } else { cross(t, X(s * wx), Z(wz), R * k); cross(b, X(s * wx * 0.98), Z(wz), R * k); }
    if (!raf && o.yellowNose) { t.fillStyle = LW.yellow; t.fillRect(X(s * half) - (s > 0 ? 0.5 * k : 0), 0, 0.5 * k, PLAN); }
    if (raf) for (const g of [t, b]) { g.fillStyle = '#8f2a22'; for (const x of [2.05, 2.35, 2.75, 3.3, 4.1]) g.fillRect(X(s * x) - 0.07 * k, Z(-0.9 + x * 0.08), 0.14 * k, 0.2 * k); } // gun patches
    // soot from guns and engines
    for (const g of [t, b]) for (const x of big || type === 'bf110' ? [2.65] : [2.3, 2.9]) for (let i = 0; i < 7; i++) {
      const q = (big ? 0.5 : 0.16) * k, z = Z(-0.4 + i * (big ? 0.7 : 0.28)), gr = g.createRadialGradient(X(s * x), z, 0, X(s * x), z, q * 1.5); gr.addColorStop(0, `rgba(15,12,10,${0.17 - i * 0.02})`); gr.addColorStop(1, 'rgba(15,12,10,0)'); g.fillStyle = gr; g.fillRect(X(s * x) - q * 2, z - q * 2, q * 4, q * 4);
    }
  }
  grime(t, PLAN, PLAN, r, 260, 0.07); grime(b, PLAN, PLAN, r, 220, 0.06);
  // --- panel lines and rivets (black = groove, white = raised, mid grey = flat)
  for (const g of [d, d2]) {
    g.fillStyle = '#808080'; g.fillRect(0, 0, PLAN, PLAN);
    const line = (x1, z1, x2, z2, w = 1.6) => { g.strokeStyle = '#303030'; g.lineWidth = w; g.beginPath(); g.moveTo(X(x1), Z(z1)); g.lineTo(X(x2), Z(z2)); g.stroke(); const n = Math.hypot(x2 - x1, z2 - z1) * k / 7; g.fillStyle = 'rgba(200,200,200,.55)'; for (let i = 0; i < n; i++) { const u = i / n; g.fillRect(X(x1 + (x2 - x1) * u) + 3, Z(z1 + (z2 - z1) * u) + 3, 1.3, 1.3); } };
    const c0 = big ? 4.4 : 2.5;
    for (const s of [-1, 1]) {
      for (let i = 1; i < (big ? 14 : 9); i++) { const x = s * i * half / (big ? 14 : 9); line(x, -2, x, c0 + 1, 1.3); }
      line(0, -c0 * 0.12, s * half, 0.25, 1.4); line(0, c0 * 0.22, s * half, c0 * 0.26, 1.4); line(0, c0 * 0.47, s * half, c0 * 0.4, 1.4);
      line(s * half * 0.55, c0 * 0.5, s * half, c0 * 0.4, 3.2); line(s * half * 0.55, c0 * 0.5, s * half * 0.55, c0, 3.2); // aileron
      line(s * 0.6, c0 * 0.54, s * half * 0.54, c0 * 0.5, 2.6); // flap
      const tz = len - (big ? 2.2 : 1.35); line(0, tz, s * half * 0.4, tz, 3); // elevator
      for (let i = 0; i < 6; i++) { const x = s * (0.9 + r() * (half - 2)), z = r() * c0 * 0.4; g.strokeStyle = '#383838'; g.lineWidth = 1.3; g.strokeRect(X(x), Z(z), 0.34 * k, 0.26 * k); }
    }
  }
  // --- side view, port in the upper half, starboard in the lower half (z -> right)
  const ks = SIDE / (len + front), H = Math.round(ks * 3.6), [sd, g] = canvas(SIDE, H * 2), [ds, e] = canvas(SIDE, H * 2);
  const S = (z) => (z + front) * ks; e.fillStyle = '#808080'; e.fillRect(0, 0, SIDE, H * 2);
  for (let q = 0; q < 2; q++) {
    const y0 = q * H, Y = (y) => y0 + (1.9 - y) * ks; g.save(); g.beginPath(); g.rect(0, y0, SIDE, H); g.clip();
    g.fillStyle = 'rgba(0,0,0,0)';
    // decals only; the camouflage below comes from the plan view. Alpha = opacity.
    const mid = (z) => { const f = spec.fuse; let i = 0; while (i < f.length - 2 && f[i + 1][0] < z) i++; const u = clamp((z - f[i][0]) / (f[i + 1][0] - f[i][0]), 0, 1); return [(f[i][2] + f[i][3]) / 2 * (1 - u) + (f[i + 1][2] + f[i + 1][3]) / 2 * u, (f[i][2] - f[i][3]) / 2 * (1 - u) + (f[i + 1][2] - f[i + 1][3]) / 2 * u]; };
    const tail = len - 0.8;
    if (!raf && fighter) { g.filter = 'blur(3px)'; for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(88,98,82,${0.2 + r() * 0.3})`; blob(g, r, S(-2 + r() * tail), Y(-0.1 + r() * 0.7), 5 + r() * 14, 5 + r() * 12, 6); } g.filter = 'none'; }
    const zr = tail * (big ? 0.5 : 0.52), [cy, ch] = mid(zr);
    const text = (s, z, y, h, col, ol) => { g.save(); g.translate(S(z), Y(y)); if (q) g.scale(-1, 1); g.font = `700 ${h * ks}px "Arial Narrow","Oswald",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (ol) { g.lineWidth = h * ks * 0.16; g.strokeStyle = ol; g.strokeText(s, 0, 0); } g.fillStyle = col; g.fillText(s, 0, 0); g.restore(); };
    const code = o.code || (raf ? 'QV K' : big ? 'A1 KL' : '7'), [c1, c2 = ''] = code.split(' ');
    if (raf) {
      roundel(g, S(zr), Y(cy), Math.min(0.46, ch * 0.92) * ks, 'A1');
      text(q ? c2 : c1, zr - 0.98, cy + 0.04, 0.62, '#a3aba6'); text(q ? c1 : c2, zr + (q ? 1.0 : 0.86), cy, 0.6, '#a3aba6');
      text('P' + (7000 + r.int(100, 899)), tail - 1.25, 0.2, 0.17, '#15161a');
      const fz = S(tail - 1.0), fw = 0.2 * ks; [['#9a2626', 0], ['#e8e4da', 1], ['#1d2d55', 2]].forEach(([c, i]) => { g.fillStyle = c; g.fillRect(fz + (i - 1.5) * fw, Y(1.35), fw, 0.8 * ks); });
    } else {
      cross(g, S(zr), Y(cy), Math.min(big ? 0.62 : 0.42, ch * 0.95) * ks);
      if (big || type === 'ju87' || type === 'bf110') { text(c1, zr - (big ? 1.35 : 1.0), cy, big ? 0.62 : 0.5, '#1c1e1d'); text(c2, zr + (big ? 1.4 : 1.05), cy, big ? 0.62 : 0.5, '#1c1e1d'); } else { text(c1, zr - 0.85, cy, 0.62, '#e2b32c', '#1a1a1a'); g.fillStyle = '#1a1a1a'; g.fillRect(S(zr + 0.62), Y(cy) - 0.12 * ks, 0.66 * ks, 0.24 * ks); g.fillStyle = '#e2b32c'; g.fillRect(S(zr + 0.66), Y(cy) - 0.08 * ks, 0.58 * ks, 0.16 * ks); }
      if (o.yellowNose) { g.fillStyle = LW.yellow; g.fillRect(0, y0, S(-1.15), H); g.fillRect(S(tail - 0.55), y0, SIDE, 1.55 * ks); }
      const sq = [S(-0.9), Y(0.12)]; g.fillStyle = '#ddd6c2'; g.beginPath(); g.moveTo(sq[0] - 0.16 * ks, sq[1] - 0.18 * ks); g.lineTo(sq[0] + 0.16 * ks, sq[1] - 0.18 * ks); g.lineTo(sq[0] + 0.14 * ks, sq[1] + 0.05 * ks); g.lineTo(sq[0], sq[1] + 0.22 * ks); g.lineTo(sq[0] - 0.14 * ks, sq[1] + 0.05 * ks); g.fill(); g.fillStyle = '#7e1f1f'; g.beginPath(); g.arc(sq[0], sq[1] - 0.02 * ks, 0.09 * ks, 0, TAU); g.fill();
    }
    if (o.boss) { g.fillStyle = raf ? '#d8b23a' : '#e9e4d6'; for (let i = 0; i < 12; i++) g.fillRect(S(tail - 1.5 + (i % 6) * 0.13), Y(1.05 - Math.floor(i / 6) * 0.26), 0.05 * ks, 0.19 * ks); }
    const ex = g.createLinearGradient(S(-2.2), 0, S(1.6), 0); ex.addColorStop(0, 'rgba(14,11,9,.62)'); ex.addColorStop(1, 'rgba(14,11,9,0)'); g.fillStyle = ex; // exhaust stain
    if (!big && type !== 'bf110') { g.beginPath(); g.moveTo(S(-2.1), Y(0.2)); g.quadraticCurveTo(S(0), Y(0.18), S(1.7), Y(0.05)); g.lineTo(S(1.7), Y(-0.2)); g.quadraticCurveTo(S(0), Y(-0.02), S(-2.1), Y(-0.02)); g.fill(); }
    g.restore();
    const vline = (z, w = 1.6) => { e.fillStyle = '#303030'; e.fillRect(S(z), y0, w, H); e.fillStyle = 'rgba(205,205,205,.6)'; for (let y = 0; y < H; y += 7) e.fillRect(S(z) + 4, y0 + y, 1.4, 1.4); };
    for (let z = -front + 0.7; z < tail; z += big ? 0.92 : 0.58) vline(z);
    for (const y of [0.42, 0.05, -0.35]) { e.fillStyle = '#383838'; e.fillRect(0, Y(y), SIDE, 1.4); e.fillStyle = 'rgba(205,205,205,.5)'; for (let x = 0; x < SIDE; x += 7) e.fillRect(x, Y(y) + 4, 1.3, 1.3); }
    e.fillStyle = '#282828'; e.fillRect(S(tail - 0.62), Y(1.9), 2.6, 1.7 * ks); // rudder hinge
  }
  // pack the relief of the three views into one texture
  const pack = (a, b2) => { const [c, q] = canvas(PLAN, PLAN), A = d.getImageData(0, 0, PLAN, PLAN), B = d2.getImageData(0, 0, PLAN, PLAN), I = q.createImageData(PLAN, PLAN), Sx = canvas(PLAN, PLAN); Sx[1].drawImage(ds, 0, 0, PLAN, PLAN); const C = Sx[1].getImageData(0, 0, PLAN, PLAN); for (let i = 0; i < A.data.length; i += 4) { I.data[i] = A.data[i]; I.data[i + 1] = B.data[i]; I.data[i + 2] = C.data[i]; I.data[i + 3] = 255; } q.putImageData(I, 0, 0); return c; };
  const tex = (c, alpha) => { const x = new T.CanvasTexture(c); x.anisotropy = 8; x.flipY = false; x.premultiplyAlpha = !!alpha; return x; };
  return { top: tex(top), bot: tex(bot), side: tex(sd, true), det: tex(pack(det, det2)), map: [ext, front, len + front, 3.6], raf, fighter };
}

const HEAD = `
uniform sampler2D tTop,tBot,tSide,tDet;uniform vec4 uMap;uniform vec3 uOpt;uniform float uDamage;uniform vec3 uNose;
varying vec3 vPm;varying vec3 vTint;varying vec3 vP;varying vec3 vN0;
float sh(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float sn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(sh(i),sh(i+vec3(1,0,0)),f.x),mix(sh(i+vec3(0,1,0)),sh(i+vec3(1,1,0)),f.x),f.y),mix(mix(sh(i+vec3(0,0,1)),sh(i+vec3(1,0,1)),f.x),mix(sh(i+vec3(0,1,1)),sh(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec2 planUV(vec3 p){return vec2((p.x+uMap.x*.5)/uMap.x,(p.z+uMap.y)/uMap.x);}
vec2 sideUV(vec3 p){return vec2((p.z+uMap.y)/uMap.z,(p.x<0.?0.:.5)+.5*(1.9-p.y)/uMap.w);}`;

const shared = {};
/** The painted material of one aircraft (textures are shared per look). */
export function makeSkin(type, spec, o = {}) {
  const key = [type, o.code, o.seed || 0, o.boss, o.yellowNose].join('|');
  if (!cache.has(key)) cache.set(key, draw(type, spec, o));
  const s = cache.get(key), m = new T.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  const u = { tTop: { value: s.top }, tBot: { value: s.bot }, tSide: { value: s.side }, tDet: { value: s.det }, uMap: { value: new T.Vector4(...s.map) }, uOpt: { value: new T.Vector3(s.raf ? 1 : 0, s.fighter ? 1 : 0, 0) }, uDamage: { value: 0 } };
  m.userData = { u, spinner: o.boss ? 0xb21f1f : s.raf ? 0x17181a : o.yellowNose ? 0xd9a922 : 0x2b3a2c };
  m.customProgramCacheKey = () => 'aircraft';
  m.onBeforeCompile = (h) => {
    Object.assign(h.uniforms, u);
    h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 pm;attribute vec3 tint;varying vec3 vPm;varying vec3 vTint;varying vec3 vP;varying vec3 vN0;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPm=pm;vTint=tint;vP=position;vN0=normal;');
    h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>' + HEAD.replace('uniform vec3 uNose;', ''))
      .replace('#include <color_fragment>', `
float part=floor(vPm.x+.5);float rough=.5,metalF=.06,groove=.5;float wear=0.;
if(part>2.5){diffuseColor.rgb=vTint;rough=vPm.y;metalF=vPm.z;}
else{
 vec2 pu=planUV(vP),su=sideUV(vP);vec3 n=normalize(vN0);
 vec3 up=texture2D(tTop,pu).rgb,dn=texture2D(tBot,pu).rgb;vec3 det=texture2D(tDet,pu).rgb;
 vec3 c;
 if(part<.5||part>1.5){ // fuselage and fin: camouflage from above, decals from the side
  float line=uOpt.x>.5?-.30+.05*sin(vP.z*1.3):(uOpt.y>.5?.30:-.12)+.04*sin(vP.z*2.1);
  float k=part>1.5?1.:smoothstep(line-.03,line+.03,vP.y);
  c=mix(dn,texture2D(tTop,planUV(vec3(vP.y*.9+vP.x*.5,0.,vP.z))).rgb,k);
  vec4 dc=texture2D(tSide,su);c=c*(1.-dc.a)+dc.rgb;
  groove=mix(texture2D(tDet,su).b,det.r,smoothstep(.75,.95,abs(n.y))*.0);
 }else{c=n.y>0.?up:dn;groove=n.y>0.?det.r:det.g;}
 c*=c*(.7+.3*c)*1.05;                                   // sRGB to linear, close enough
 c*=mix(.52,1.,smoothstep(.12,.46,groove));               // dirt in the seams
 float s1=sn(vP*vec3(9.,9.,2.2)),s2=sn(vP*31.);
 wear=smoothstep(.86,.99,s1*.74+s2*.36)*.4;              // chipped to bare metal
 c=mix(c,vec3(.52,.53,.54),wear);rough=mix(.46+.16*s1,.32,wear);metalF=mix(.04,.85,wear);
 c*=.9+.2*s1;
 if(uDamage>.02){float h=sn(vP*3.1)*.6+sn(vP*9.)*.4;float b=smoothstep(1.02-uDamage*.62,1.1-uDamage*.55,h+.12);c=mix(c,vec3(.018,.015,.013),b);rough=mix(rough,.95,b);
  float hole=smoothstep(.74,.78,sn(vP*13.)*step(1.-uDamage*.5,sn(vP*1.7)+.25));c=mix(c,vec3(.01),hole);metalF*=1.-max(b,hole);}
 diffuseColor.rgb=c;
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalF;')
      .replace('#include <normal_fragment_maps>', `if(part<2.5){vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);float h0=groove*.012;vec2 dh=vec2(dFdx(h0),dFdy(h0));
float fade=clamp(1.5-length(fwidth(vP))*22.,0.,1.);dh*=fade;vec3 r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}`);
  };
  return m;
}
makeSkin.plain = () => {
  if (shared.plain) return shared.plain;
  const m = shared.plain = new T.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  m.customProgramCacheKey = () => 'plainparts';
  m.onBeforeCompile = (h) => {
    h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 pm;attribute vec3 tint;varying vec3 vPm;varying vec3 vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPm=pm;vTint=tint;');
    h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPm;varying vec3 vTint;').replace('#include <color_fragment>', 'diffuseColor.rgb=vTint;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vPm.y;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vPm.z;');
  };
  return m;
};
export { noise2 };
