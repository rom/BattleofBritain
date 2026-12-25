// Renderer, quality levels and the post-processing chain: HDR scene with
// MSAA, bloom, sun shafts, filmic tone mapping, grading, vignette and grain.
import * as T from '../vendor/three.min.js';
import { clamp } from '../util.js';

export const QUALITY = {
  low: { px: 0.8, msaa: 0, bloom: 3, shafts: false, shadow: 0, view: 0.55, trees: 0.25, clouds: 0.4, fx: 0.5, tile: 24 },
  medium: { px: 1, msaa: 2, bloom: 4, shafts: false, shadow: 1024, view: 0.75, trees: 0.55, clouds: 0.7, fx: 0.8, tile: 32 },
  high: { px: 1.5, msaa: 4, bloom: 5, shafts: true, shadow: 2048, view: 1, trees: 1, clouds: 1, fx: 1, tile: 40 },
  ultra: { px: 2, msaa: 4, bloom: 6, shafts: true, shadow: 4096, view: 1.3, trees: 1.6, clouds: 1.4, fx: 1.3, tile: 48 },
};

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const pass = (fs, uniforms) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.autoClear = false; r.toneMapping = T.NoToneMapping; r.outputColorSpace = T.SRGBColorSpace;
    r.shadowMap.type = T.PCFShadowMap; r.info.autoReset = false;
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2)); this.cam2 = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.qs = new T.Scene(); this.qs.add(this.quad); this.quad.frustumCulled = false;
    this.down = pass(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float first;
vec3 s(vec2 o){return texture2D(t,vUv+o*px).rgb;}
void main(){vec3 c=s(vec2(0.))*4.+s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.));c/=8.;
if(first>.5){c=min(c,vec3(24.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(1.0,2.6,l);}gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new T.Vector2() }, first: { value: 0 } });
    this.up = pass(`varying vec2 vUv;uniform sampler2D t,b;uniform vec2 px;uniform float k;
vec3 s(vec2 o){return texture2D(t,vUv+o*px).rgb;}
void main(){vec3 c=s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.))+2.*(s(vec2(-1.,1.))+s(vec2(1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.)));gl_FragColor=vec4(texture2D(b,vUv).rgb+c/12.*k,1.);}`, { t: { value: null }, b: { value: null }, px: { value: new T.Vector2() }, k: { value: 0.85 } });
    this.shafts = pass(`varying vec2 vUv;uniform sampler2D t;uniform vec2 sun;uniform float k;
void main(){vec2 d=(vUv-sun)*(1./28.)*.75;vec2 u=vUv;float w=1.;vec3 a=vec3(0.);for(int i=0;i<28;i++){u-=d;a+=texture2D(t,clamp(u,0.,1.)).rgb*w;w*=.95;}gl_FragColor=vec4(a*k/28.,1.);}`, { t: { value: null }, sun: { value: new T.Vector2() }, k: { value: 0 } });
    this.final = pass(`varying vec2 vUv;uniform sampler2D t,b,g;uniform float expo,time,grain,vig,hurt,sepia,bloomK,fade,flash,warp;uniform vec3 lift,gain;uniform float sat;uniform vec2 res;
vec3 aces(vec3 x){x*=.72;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 c=vUv-.5;vec2 uv=vUv;float d2=dot(c,c);
vec3 col;if(warp>.001){vec2 o=c*d2*warp;col=vec3(texture2D(t,uv-o*1.3).r,texture2D(t,uv-o).g,texture2D(t,uv-o*.7).b);}else col=texture2D(t,uv).rgb;
col+=texture2D(b,uv).rgb*bloomK+texture2D(g,uv).rgb;col*=expo;col=aces(col);
col=pow(col,vec3(1./2.2));col=col*gain+lift*(1.-col);float l=dot(col,vec3(.299,.587,.114));col=mix(vec3(l),col,sat);
col=mix(col,vec3(l)*vec3(1.08,.95,.76),sepia);
col*=1.-vig*smoothstep(.12,.62,d2);col=mix(col,vec3(.55,.02,.0),hurt*smoothstep(.06,.5,d2));
col+=(h(vUv*res+fract(time)*91.)-.5)*grain;col=mix(col,vec3(1.,.96,.88),flash);col*=1.-fade;
gl_FragColor=vec4(col,1.);}`, {
      t: { value: null }, b: { value: null }, g: { value: null }, expo: { value: 1 }, time: { value: 0 }, grain: { value: 0.016 }, vig: { value: 0.42 }, hurt: { value: 0 }, sepia: { value: 0 }, bloomK: { value: 0.32 },
      fade: { value: 0 }, flash: { value: 0 }, warp: { value: 0 }, lift: { value: new T.Vector3(0.0, 0.006, 0.014) }, gain: { value: new T.Vector3(1.03, 1.0, 0.96) }, sat: { value: 1.08 }, res: { value: new T.Vector2(1, 1) },
    });
    this.black = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    this.sunScreen = null; this.time = 0;
    this.setQuality('medium');
  }

  setQuality(name) {
    this.qname = QUALITY[name] ? name : 'medium'; this.q = QUALITY[this.qname];
    this.r.shadowMap.enabled = this.q.shadow > 0; this.scale = 1; this.resize(true);
  }

  resize(force) {
    const w = Math.max(2, this.canvas.clientWidth || innerWidth), h = Math.max(2, this.canvas.clientHeight || innerHeight);
    // never render more than about 4K at ultra, 1440p at high ...
    const cap = { low: 0.9e6, medium: 2.1e6, high: 3.7e6, ultra: 8.4e6 }[this.qname];
    let pr = Math.min(devicePixelRatio || 1, this.q.px < 1 ? 1 : this.q.px) * (this.q.px < 1 ? this.q.px : 1) * this.scale;
    pr = Math.min(pr, Math.sqrt(cap / (w * h)));
    const W = Math.round(w * pr), H = Math.round(h * pr);
    if (!force && W === this.W && H === this.H) return;
    this.W = W; this.H = H; this.aspect = w / h; this.r.setPixelRatio(1); this.r.setSize(W, H, false);
    for (const t of [this.rt, ...(this.mips || []), ...(this.ups || []), this.sh]) t?.dispose();
    const o = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
    this.rt = new T.WebGLRenderTarget(W, H, { ...o, samples: this.q.msaa, depthTexture: new T.DepthTexture(W, H, T.FloatType) });
    this.mips = []; this.ups = [];
    for (let i = 0, a = W >> 1, b = H >> 1; i < this.q.bloom && a > 4 && b > 4; i++, a >>= 1, b >>= 1) { this.mips.push(new T.WebGLRenderTarget(a, b, { ...o, depthBuffer: false })); this.ups.push(new T.WebGLRenderTarget(a, b, { ...o, depthBuffer: false })); }
    this.sh = new T.WebGLRenderTarget(W >> 2 || 1, H >> 2 || 1, { ...o, depthBuffer: false });
    this.final.uniforms.res.value.set(W, H);
  }

  blit(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.cam2); }

  /** views: [{ scene, camera, rect: [x, y, w, h] in 0..1, overlay: {scene, camera} }] */
  render(views, dt) {
    const r = this.r; this.time += dt; r.info.reset();
    r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.setScissorTest(false); r.clear();
    for (const v of views) {
      const [x, y, w, h] = v.rect || [0, 0, 1, 1];
      this.rt.viewport.set(x * this.W, y * this.H, w * this.W, h * this.H); this.rt.scissor.copy(this.rt.viewport); this.rt.scissorTest = views.length > 1; r.setRenderTarget(this.rt);
      const a = (w * this.W) / (h * this.H); if (Math.abs(v.camera.aspect - a) > 1e-4) { v.camera.aspect = a; v.camera.updateProjectionMatrix(); }
      v.before?.(); r.render(v.scene, v.camera);
      if (v.overlay) { r.clearDepth(); if (Math.abs(v.overlay.camera.aspect - a) > 1e-4) { v.overlay.camera.aspect = a; v.overlay.camera.updateProjectionMatrix(); } r.render(v.overlay.scene, v.overlay.camera); }
    }
    this.rt.viewport.set(0, 0, this.W, this.H); this.rt.scissorTest = false;
    const D = this.down.uniforms, U = this.up.uniforms, F = this.final.uniforms, n = this.mips.length;
    let src = this.rt;
    for (let i = 0; i < n; i++) { D.t.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.first.value = i === 0 ? 1 : 0; this.blit(this.down, this.mips[i]); src = this.mips[i]; }
    let up = this.mips[n - 1];
    for (let i = n - 2; i >= 0; i--) { U.t.value = up.texture; U.b.value = this.mips[i].texture; U.px.value.set(0.5 / up.width, 0.5 / up.height); this.blit(this.up, this.ups[i]); up = this.ups[i]; }
    let shaft = this.black;
    if (this.q.shafts && this.sunScreen && views.length === 1 && this.sunScreen.k > 0.01) { this.shafts.uniforms.t.value = this.mips[1].texture; this.shafts.uniforms.sun.value.set(this.sunScreen.x, this.sunScreen.y); this.shafts.uniforms.k.value = this.sunScreen.k; this.blit(this.shafts, this.sh); shaft = this.sh.texture; }
    F.t.value = this.rt.texture; F.b.value = up.texture; F.g.value = shaft; F.time.value = this.time;
    this.blit(this.final, null);
  }

  /** Lowers the resolution when frames take too long (and raises it again). */
  adapt(ms) {
    this.avg = this.avg ? this.avg * 0.96 + ms * 0.04 : ms; this.cool = (this.cool || 0) - ms;
    if (this.cool > 0) return;
    if (this.avg > 24 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * 0.86); this.cool = 2500; this.resize(true); } else if (this.avg < 12 && this.scale < 1) { this.scale = clamp(this.scale * 1.1, 0.5, 1); this.cool = 5000; this.resize(true); }
  }
}
