// Terrain (quadtree tiles with a procedural August countryside) and sea.
import * as T from '../vendor/three.min.js';
import { fbm2 } from '../util.js';
import { SIZE, height, shore, town, wood } from '../sim/world.js';
import { AIR, SKYFN } from './sky.js';

const MAPN = 512;
let cover;
/** World overview texture: height/160, woodland, town, shore distance. */
export function coverMap() {
  if (cover) return cover;
  const d = new Uint8Array(MAPN * MAPN * 4);
  for (let j = 0; j < MAPN; j++) for (let i = 0; i < MAPN; i++) {
    const x = ((i + 0.5) / MAPN - 0.5) * SIZE, z = ((j + 0.5) / MAPN - 0.5) * SIZE, s = shore(x, z), o = (j * MAPN + i) * 4;
    if (s > 0) { d[o] = Math.min(255, height(x, z) / 160 * 255); d[o + 1] = wood(x, z) * 255; d[o + 2] = town(x, z) * 255; }
    d[o + 3] = Math.max(0, Math.min(255, 128 + s / 4));
  }
  cover = new T.DataTexture(d, MAPN, MAPN, T.RGBAFormat); cover.magFilter = cover.minFilter = T.LinearFilter; cover.needsUpdate = true; return cover;
}

const GLN = `
float lh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ln(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(lh(i),lh(i+vec2(1,0)),f.x),mix(lh(i+vec2(0,1)),lh(i+vec2(1,1)),f.x),f.y);}
float lf(vec2 p){return ln(p)*.5+ln(p*2.1+3.7)*.27+ln(p*4.3+1.3)*.15+ln(p*8.7)*.08;}`;

function landMaterial() {
  const m = new T.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.customProgramCacheKey = () => 'land';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, AIR, { tCover: { value: coverMap() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vNw=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW;varying vec3 vNw;uniform sampler2D tCover;${GLN}
float gBump;`)
      .replace('#include <color_fragment>', `
vec2 p=vW.xz;float dist=length(vW-cameraPosition);float px=length(fwidth(p));gBump=0.;
vec4 cv=texture2D(tCover,p/${SIZE}.+.5);
float n1=lf(p/210.),n2=lf(p/31.),n3=mix(ln(p/3.1),.5,clamp(px*.5-.4,0.,1.));
// parishes: big cells, each with its own field direction and field size
vec2 wp=p+vec2(ln(p/900.),ln(p/900.+9.))*520.;vec2 pr=floor(wp/1500.);float ph=lh(pr);
float an=ph*3.14;vec2 q=mat2(cos(an),sin(an),-sin(an),cos(an))*(p+vec2(ln(p/330.),ln(p/330.+5.))*70.);
vec2 fs=vec2(150.+170.*lh(pr+3.),105.+130.*lh(pr+7.));q.x+=fs.x*lh(vec2(floor(q.y/fs.y),ph))*2.;
vec2 id=floor(q/fs),fq=fract(q/fs);float h=lh(id+pr*17.);
vec2 e2=min(fq,1.-fq)*fs;float edge=min(e2.x,e2.y);
vec3 grass=mix(vec3(.1,.145,.048),vec3(.165,.195,.07),n1);
vec3 c=h<.42?mix(grass,vec3(.12,.18,.055),lh(id+2.)):h<.66?mix(vec3(.46,.35,.13),vec3(.55,.44,.19),lh(id+5.)):h<.78?vec3(.38,.31,.17):h<.88?vec3(.2,.135,.085):vec3(.125,.19,.05);
float det=clamp(1.3-px*.7,0.,1.);
float rows=sin((h>.42?q.x:q.y)*1.9);c*=1.+rows*.09*det*step(.42,h);c*=.8+.4*n2;c*=.88+.24*n3;
if(h>.66&&h<.78){vec2 st=fract(q/9.)-.5;float sh=smoothstep(.2,.14,length(st))*det;c=mix(c,vec3(.6,.47,.2),sh);gBump+=sh;}   // stooks of corn
float hw=2.6+px*.7;float hedge=(1.-smoothstep(hw,hw+2.5+px,edge))*(.55+.45*smoothstep(.25,.5,ln(p/17.)));c=mix(c,vec3(.035,.065,.02)*(.7+.7*n3),hedge*.9);gBump+=hedge*1.6;
// lanes along some parish borders
vec2 pf=fract(wp/1500.);float le=min(min(pf.x,1.-pf.x),min(pf.y,1.-pf.y))*1500.;float lane=1.-smoothstep(2.6+px*.2,4.4+px*.7,le);c=mix(c,vec3(.36,.33,.26),lane*.8/(1.+px*.16));
// woods
float w=smoothstep(.38,.62,cv.g+(n2-.5)*.55+(n1-.5)*.3);float cr=lf(p/9.);c=mix(c,mix(vec3(.022,.05,.014),vec3(.075,.12,.03),cr),w);gBump=mix(gBump,cr*3.2,w);
// towns: streets, roofs and gardens
if(cv.b>.05){vec2 tq=mat2(.94,.34,-.34,.94)*p;vec2 bs=vec2(74.,46.);vec2 bi=floor(tq/bs),bf=fract(tq/bs)*bs;float street=1.-smoothstep(3.,4.5+px,min(min(bf.x,bs.x-bf.x),min(bf.y,bs.y-bf.y)));
 vec2 hq=tq/vec2(11.,13.);float hh=lh(floor(hq));vec3 rf=mix(vec3(.2,.08,.05),vec3(.13,.12,.125),step(.5,hh))*(.7+.6*lh(floor(hq)+4.));vec2 hf=fract(hq);float roof=step(.14,hf.x)*step(hf.x,.9)*step(.2,hf.y)*step(hf.y,.86)*step(.24,hh);
 vec3 tc=mix(vec3(.11,.14,.06),rf,roof);tc=mix(tc,vec3(.2,.19,.18),street);tc=mix(tc,vec3(.17,.12,.09),clamp(px*.12-.35,0.,.8));float tk=smoothstep(.28,.55,cv.b+(n2-.5)*.35);c=mix(c,tc,tk);gBump=mix(gBump,roof*.35,tk);}
// shore: beach, chalk cliffs with flint bands and grass caps
float slope=1.-vNw.y;float sand=1.-smoothstep(3.6,6.,vW.y+n2*2.);c=mix(c,mix(vec3(.5,.42,.29),vec3(.38,.33,.25),n2)*(.85+.3*n3),sand);
float ck=smoothstep(.13,.26,slope+(n2-.5)*.12)*step(2.,vW.y);float band=ln(vec2(vW.y*.9,p.x/60.))*.5+ln(vec2(vW.y*.23,(p.x+p.y)/19.))*.5;
vec3 chalk=mix(vec3(.62,.6,.53),vec3(.9,.89,.83),band);chalk=mix(chalk,vec3(.24,.27,.13),smoothstep(.66,.82,lf(vec2(p.x+p.y,vW.y*1.6)/26.))*.55);c=mix(c,chalk,ck);gBump+=ck*band*3.;
diffuseColor.rgb=c;`)
      .replace('#include <normal_fragment_maps>', `{float fd=clamp(1.4-px*.35,0.,1.);if(fd>0.){vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);vec2 dh=vec2(dFdx(gBump),dFdy(gBump))*fd*.8;vec3 r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2));}}`);
  };
  return m;
}

class Tile {
  constructor(x, z, s, n) { this.x = x; this.z = z; this.s = s; this.n = n; this.kids = null; this.mesh = null; this.state = 0; }
}
export class Land {
  constructor(scene, q) {
    this.scene = scene; this.q = q; this.N = q.tile; this.mat = landMaterial(); this.group = new T.Group(); scene.add(this.group);
    this.root = new Tile(0, 0, SIZE, 0); this.jobs = [];
    this.index = this.makeIndex(this.N);
    this.water(scene);
  }
  makeIndex(n) { const idx = [], w = n + 3; for (let j = 0; j < n + 2; j++) for (let i = 0; i < n + 2; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d); } return new T.BufferAttribute(new Uint16Array(idx), 1); }
  // builds a tile mesh with a skirt (outer ring pushed down); false = all sea
  build(t) {
    const n = this.N, h = t.s / n, w = n + 3, pos = new Float32Array(w * w * 3), nor = new Float32Array(w * w * 3), H = new Float32Array((n + 3) * (n + 3)); let land = false, lo = 1e9, hi = -1e9;
    const X = (i) => t.x - t.s / 2 + (i - 1) * h, Z = (j) => t.z - t.s / 2 + (j - 1) * h;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const v = height(X(i), Z(j)); H[j * w + i] = v; if (v > 0) land = true; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!land) return null;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const o = j * w + i, ed = i === 0 || j === 0 || i === w - 1 || j === w - 1, ci = Math.min(w - 2, Math.max(1, i)), cj = Math.min(w - 2, Math.max(1, j));
      pos[o * 3] = X(ci); pos[o * 3 + 1] = H[cj * w + ci] - (ed ? h * 0.8 + 5 : 0); pos[o * 3 + 2] = Z(cj);
      const dx = H[cj * w + ci - 1] - H[cj * w + ci + 1], dz = H[(cj - 1) * w + ci] - H[(cj + 1) * w + ci], l = Math.hypot(dx, 2 * h, dz); nor[o * 3] = dx / l; nor[o * 3 + 1] = 2 * h / l; nor[o * 3 + 2] = dz / l;
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setIndex(this.index);
    g.boundingSphere = new T.Sphere(new T.Vector3(t.x, (lo + hi) / 2, t.z), t.s * 0.72 + (hi - lo) / 2 + 20);
    const m = new T.Mesh(g, this.mat); m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); return m;
  }
  /** Chooses tiles for the camera; builds a few missing ones per call. */
  update(cam, budget = 3) {
    const show = [], want = [], min = this.q.view > 0.9 ? 1024 : 2048, k = 1.15 * this.q.view, stamp = this.stamp = (this.stamp || 0) + 1;
    const ready = (t) => t.state === 2;
    const walk = (t) => {
      const dx = Math.max(0, Math.abs(cam.x - t.x) - t.s / 2), dz = Math.max(0, Math.abs(cam.z - t.z) - t.s / 2), d = Math.hypot(dx, dz, cam.y * 0.8); t.used = stamp;
      if (!ready(t)) want.push([d - t.s, t]);
      if (t.s > min && d < t.s * k && t.mesh !== null || !t.mesh && t.state === 0 && t.s > 8192) {
        t.kids ||= [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => new Tile(t.x + a * t.s / 4, t.z + b * t.s / 4, t.s / 2, t.n + 1));
        if (t.kids.every(ready)) { t.kids.forEach(walk); return; }
        for (const c of t.kids) if (!ready(c)) want.push([d, c]); else c.used = stamp;
      }
      if (t.mesh) show.push(t.mesh);
    };
    walk(this.root);
    want.sort((a, b) => a[0] - b[0]);
    for (const [, t] of want.slice(0, budget)) if (t.state === 0) { t.mesh = this.build(t); t.state = 2; }
    for (const m of this.shown || []) m.visible = false;
    for (const m of show) m.visible = true; this.shown = show; this.pending = want.length;
    if (stamp % 240 === 0) this.prune(this.root, stamp);
    this.sea.position.set(Math.round(cam.x / 512) * 512, 0, Math.round(cam.z / 512) * 512);
    return want.length;
  }
  prune(t, stamp) { if (!t.kids) return; for (const c of t.kids) this.prune(c, stamp); if (t.kids.every((c) => stamp - (c.used || 0) > 600 && !c.kids)) { for (const c of t.kids) if (c.mesh) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); } t.kids = null; } }
  /** Builds everything needed for a place (mission loading). */
  prepare(pos) { for (let i = 0; i < 40; i++) if (this.update(pos, 24) === 0) break; }

  water(scene) {
    // tileable wave normals
    const N = 256, d = new Uint8Array(N * N * 4), H = new Float32Array(N * N);
    const per = (x, y, f, s) => { let v = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const u = x / N, w = y / N, k = (a ? u : 1 - u) * (b ? w : 1 - w); v += k * fbm2((x + (a ? 0 : N)) / f + s, (y + (b ? 0 : N)) / f + s, 4); } return v; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = per(x, y, 26, 3) + 0.4 * (1 - Math.abs(per(x, y, 13, 9) * 2 - 1));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, g = (a, b) => H[((b + N) % N) * N + (a + N) % N]; d[o] = 128 + (g(x - 1, y) - g(x + 1, y)) * 520; d[o + 1] = 128 + (g(x, y - 1) - g(x, y + 1)) * 520; d[o + 2] = H[y * N + x] / 1.4 * 255; d[o + 3] = 255; }
    const t = new T.DataTexture(d, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    this.uSea = { tW: { value: t }, tCover: { value: coverMap() }, cSea: { value: new T.Color(0x14404f) }, uSunC: { value: new T.Color(1, 1, 1) }, dens: { value: 1 / 15500 } };
    const g = new T.CircleGeometry(46000, 72, 0, Math.PI * 2); g.rotateX(-Math.PI / 2);
    this.sea = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: { ...AIR, ...this.uSea }, toneMapped: false,
      vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 vW;uniform sampler2D tW,tCover;uniform vec3 cSea,uSunC;uniform float dens;${SKYFN}
void main(){vec3 V=vW-cameraPosition;float D=length(V);V/=D;vec2 p=vW.xz;float t=uTime;
vec3 a=texture2D(tW,p/61.+vec2(t*.021,t*.013)).xyz,b=texture2D(tW,p/187.-vec2(t*.011,-t*.008)).xyz,c=texture2D(tW,p/941.+vec2(t*.003,0.)).xyz,e=texture2D(tW,p/4300.).xyz;
float f1=clamp(1.-D/1400.,0.,1.),f2=clamp(1.-D/6000.,.0,1.);
vec2 n=(a.xy-.5)*f1*.95+(b.xy-.5)*(.35+.65*f2)*.85+(c.xy-.5)*.55+(e.xy-.5)*.2;vec3 N=normalize(vec3(n.x,1.25,n.y));
float sh=(texture2D(tCover,p/${SIZE}.+.5).a*255.-128.)*4.;
vec3 deep=cSea*cSea*2.7+vec3(.0,.006,.012),shal=mix(cSea,vec3(.16,.42,.38),.5)*.62;vec3 w=mix(deep,shal,smoothstep(-420.,-10.,sh+(c.z-.5)*160.));
w=mix(vec3(.05,.062,.05)*(.8+.5*b.z),w,smoothstep(-9600.,-7600.,p.y));w*=.8+.5*b.z*c.z*1.6;float day=1.-uNight*.85;w*=day;
float fr=.02+.98*pow(1.-max(dot(-V,N),0.),5.);vec3 R=reflect(V,N);R.y=abs(R.y);
vec3 col=mix(w,skyColor(normalize(R))*.92,clamp(fr,0.,.94));
vec3 Hv=normalize(uSun-V);float gl=pow(max(dot(N,Hv),0.),mix(90.,420.,f1));col+=uSunC*gl*mix(1.1,3.2,f1);
float crest=smoothstep(.72,.9,a.z*.5+b.z*.35+c.z*.25)*smoothstep(.45,.75,texture2D(tW,p/19.+vec2(t*.05,0.)).z)*clamp(1.-D/2600.,0.,1.);col+=vec3(.5,.55,.55)*crest*.35*day;
float surf=smoothstep(-95.,-8.,sh+(b.z-.5)*70.+sin(t*.55+sh*.09+b.z*5.)*16.);float foam=smoothstep(.42,.75,a.z+surf*.42)*surf*smoothstep(-8600.,-7600.,p.y);col=mix(col,vec3(.82,.86,.86)*day,foam*.85);
float f=1.-exp(-pow(D*dens*uFogK*mix(.55,1.,exp(-cameraPosition.y*.5/2600.)),1.35));col=mix(col,skyColor(normalize(vec3(V.x,.015,V.z))),f);
gl_FragColor=vec4(col,1.);}`,
    }));
    this.sea.frustumCulled = false; this.sea.renderOrder = -1; scene.add(this.sea);
  }
  setSky(p) { this.uSea.cSea.value.setHex(p.sea); this.uSea.uSunC.value.setHex(p.sun).multiplyScalar(p.night ? 0.35 : p.si / 4); }
}
