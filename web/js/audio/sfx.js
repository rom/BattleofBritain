// Sound effects, synthesised with WebAudio: engines, guns, explosions, flak,
// bells and sirens. Speech is recorded (voice.js); the babble here only stands in
// for a recording that could not be loaded.
import { clamp } from '../util.js';
import { settings } from '../settings.js';
import { Voice } from './voice.js';

const R = Math.random;
// balance of the effects against music and engine
const GAIN = { click: 2.2, key: 2.2, move: 2, back: 1.8, mg: 2.1, cannon: 1.8, hit: 2.2, hurt: 1.8, flak: 1.6, aa: 1.5, splash: 1.7, trick: 1.6, warn: 1.4, wave: 2, boom: 0.95, stuka: 1.6 };

export class Sound {
  constructor() { this.ctx = null; this.loops = {}; this.last = {}; this.live = 0; this.voice = new Voice(this); this.under = 1; }
  /** Must be called from a click or key press the first time. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return this.ctx; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { this.init(new C({ latencyHint: 'interactive' })); } catch { return null; } return this.ctx;
  }
  init(c) {
    this.ctx = c; const lim = this.lim = c.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 8; lim.ratio.value = 8; lim.attack.value = 0.003; lim.release.value = 0.16; lim.connect(c.destination); this.out = c.createGain(); this.out.connect(lim); this.musicOut = c.createGain(); this.musicOut.connect(lim); this.voiceOut = c.createGain(); this.voiceOut.connect(lim);
    const n = c.sampleRate * 2, w = c.createBuffer(1, n, c.sampleRate), d = w.getChannelData(0), b = c.createBuffer(1, n, c.sampleRate), e = b.getChannelData(0); let q = 0; for (let i = 0; i < n; i++) { d[i] = R() * 2 - 1; q = (q + 0.04 * d[i]) / 1.02; e[i] = q * 4.5; } this.white = w; this.brown = b;
    const L = Math.floor(c.sampleRate * 2.4), ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const x = ir.getChannelData(k); let lp = 0; for (let i = 0; i < L; i++) { const t = i / L; lp += ((R() * 2 - 1) - lp) * (0.65 - 0.5 * t); x[i] = lp * Math.pow(1 - t, 2.6); } } this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.5; this.rev.connect(rg); rg.connect(this.out); this.mrev = c.createConvolver(); this.mrev.buffer = ir; const mg = c.createGain(); mg.gain.value = 0.55; this.mrev.connect(mg); mg.connect(this.musicOut); this.vrev = c.createConvolver(); this.vrev.buffer = ir; this.vrev.connect(this.voiceOut); this.apply();
  }
  apply() { if (!this.ctx) return; const t = this.ctx.currentTime; const k = this.under < 1 ? 0.06 : 0.25; this.out.gain.setTargetAtTime(settings.sound * this.under, t, k); this.musicOut.gain.setTargetAtTime(settings.music * 0.75 * (this.duck ?? 1) * this.under, t, k); this.voiceOut.gain.setTargetAtTime(settings.voice * 1.5, t, 0.05); }
  /** Everything else is turned down while somebody speaks. */
  talking(on) { this.under = on ? 0.5 : 1; this.apply(); }
  /** One shot of filtered noise. */
  noise(o) {
    const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = o.brown ? this.brown : this.white; s.loop = true; s.playbackRate.value = o.rate || 1; f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.f0, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur); f.Q.value = o.q || 0.7; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime((o.vol * (this.mul || 1)), t + (o.a || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur); s.connect(f); f.connect(g); this.end(g, o); s.start(t, R() * 1.5); s.stop(t + o.dur + 0.02); this.count(s);
  }
  tone(o) {
    const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createOscillator(), g = c.createGain(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f0, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.slide || o.dur)); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime((o.vol * (this.mul || 1)), t + (o.a || 0.004)); if (o.hold) g.gain.setValueAtTime((o.vol * (this.mul || 1)), t + o.hold); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur); s.connect(g); this.end(g, o); s.start(t); s.stop(t + o.dur + 0.02); this.count(s);
  }
  count(s) { this.live++; s.onended = () => { this.live--; s.disconnect(); }; }
  end(g, o) { let n = g; if (o.pan) { const p = this.ctx.createStereoPanner?.(); if (p) { p.pan.value = clamp(o.pan, -1, 1); g.connect(p); n = p; } } n.connect(this.out); if (o.wet) { const w = this.ctx.createGain(); w.gain.value = o.wet; n.connect(w); w.connect(this.rev); } }
  /** Limits how often a sound may repeat. */
  every(k, ms) { const n = performance.now(); if (n - (this.last[k] ?? -1e9) < ms) return false; this.last[k] = n; return true; }

  play(name, o = {}) {
    if (!this.ctx || settings.sound <= 0 || this.live > 70) return; const v = o.vol ?? 1, pan = o.pan || 0; if (v < 0.02) return; this.mul = GAIN[name] || 1;
    switch (name) {
      case 'click': this.tone({ f0: 900, f1: 500, dur: 0.05, vol: 0.12, type: 'triangle' }); this.noise({ f0: 3500, type: 'bandpass', dur: 0.03, vol: 0.1 }); break;
      case 'move': this.noise({ f0: 2200, type: 'bandpass', q: 3, dur: 0.035, vol: 0.1 }); break;
      case 'back': this.tone({ f0: 420, f1: 260, dur: 0.09, vol: 0.12, type: 'triangle' }); break;
      case 'stamp': this.noise({ f0: 500, f1: 90, dur: 0.16, vol: 0.7, brown: true, wet: 0.2 }); this.tone({ f0: 130, f1: 55, dur: 0.12, vol: 0.4 }); break;
      case 'key': this.noise({ f0: 2600 + R() * 900, type: 'bandpass', q: 2, dur: 0.028, vol: 0.1 }); this.tone({ f0: 190, f1: 120, dur: 0.03, vol: 0.06 }); break;
      case 'mg': if (!this.every('mg' + (o.k || ''), 48)) return; this.noise({ f0: 2700, f1: 500, dur: 0.075, vol: 0.34 * v, pan, wet: 0.06 }); this.tone({ f0: 210 + R() * 40, f1: 70, dur: 0.06, vol: 0.26 * v, type: 'square', pan }); break;
      case 'cannon': if (!this.every('cn' + (o.k || ''), 75)) return; this.noise({ f0: 1500, f1: 180, dur: 0.13, vol: 0.5 * v, pan, wet: 0.1 }); this.tone({ f0: 150, f1: 42, dur: 0.12, vol: 0.45 * v, pan }); break;
      case 'hit': if (!this.every('hit', 45)) return; this.noise({ f0: 3400 + R() * 1500, type: 'bandpass', q: 5, dur: 0.06, vol: 0.4 * v, pan }); break;
      case 'hurt': if (!this.every('hurt', 90)) return; this.noise({ f0: 900, f1: 200, dur: 0.2, vol: 0.6, wet: 0.1 }); this.tone({ f0: 320 + R() * 200, f1: 120, dur: 0.14, vol: 0.28, type: 'square' }); break;
      case 'boom': { const s = o.size || 1; if (!this.every('boom', 40)) return; this.noise({ f0: 1800, f1: 60, dur: 0.9 + 0.5 * s, vol: Math.min(1.1, 0.75 * v * Math.sqrt(s)), brown: true, pan, wet: 0.35, rate: 0.9 + R() * 0.3 }); this.tone({ f0: 95, f1: 28, dur: 0.6, vol: 0.55 * v, pan }); this.noise({ f0: 5200, f1: 700, dur: 0.18, vol: 0.4 * v, pan }); if (s > 2) this.noise({ at: 0.24, f0: 900, f1: 45, dur: 2, vol: 0.7 * v, brown: true, wet: 0.5 }); break; }
      case 'flak': if (!this.every('flak', 60)) return; this.noise({ f0: 1300, f1: 110, dur: 0.42, vol: 0.55 * v, pan, wet: 0.3 }); this.tone({ f0: 120, f1: 40, dur: 0.2, vol: 0.4 * v, pan }); break;
      case 'aa': if (!this.every('aa', 90)) return; this.noise({ f0: 700, f1: 90, dur: 0.24, vol: 0.4 * v, pan, brown: true, wet: 0.25 }); break;
      case 'splash': if (!this.every('spl', 60)) return; this.noise({ f0: 2600, f1: 500, dur: 0.5, vol: 0.28 * v, pan, a: 0.03 }); break;
      case 'whistle': this.tone({ f0: 1700, f1: 480, dur: 1.5, vol: 0.07 * v, a: 0.1, pan }); break;
      case 'stuka': if (!this.every('stuka', 1600)) return; for (const k of [1, 1.51]) this.tone({ f0: 330 * k, f1: 760 * k, slide: 2.4, dur: 3.2, vol: 0.055 * v, a: 0.4, hold: 2.2, type: 'sawtooth', pan, wet: 0.3 }); break;
      case 'pickup': [0, 4, 7, 12].forEach((n, i) => this.tone({ at: i * 0.055, f0: 520 * Math.pow(2, n / 12), dur: 0.22, vol: 0.17, type: 'triangle', wet: 0.2 })); break;
      case 'trick': this.noise({ f0: 500, f1: 2400, type: 'bandpass', dur: 0.5, vol: 0.3 * v, a: 0.15 }); break;
      case 'special': this.noise({ f0: 200, f1: 3800, type: 'bandpass', q: 1.4, dur: 1.2, vol: 0.6, a: 0.5, wet: 0.3 }); this.tone({ f0: 70, f1: 190, dur: 1.3, vol: 0.3, type: 'sawtooth', a: 0.4 }); break;
      case 'warn': if (!this.every('warn', 900)) return; for (const at of [0, 0.16]) this.tone({ at, f0: 740, dur: 0.1, vol: 0.13, type: 'square' }); break;
      case 'heat': this.noise({ f0: 4200, type: 'highpass', dur: 0.9, vol: 0.18, a: 0.05 }); break;
      case 'bell': for (let i = 0; i < 26; i++) for (const [k, g] of [[1, 0.1], [2.76, 0.07], [5.4, 0.035]]) this.tone({ at: i * 0.085, f0: 830 * k, dur: 0.24, vol: g, wet: 0.15 }); break;
      case 'engine': this.noise({ f0: 90, f1: 420, dur: 3.4, vol: 0.8, brown: true, a: 1.4 }); for (let i = 0; i < 14; i++) this.noise({ at: 0.13 * i * (1 - i * 0.02), f0: 700, f1: 80, dur: 0.16, vol: 0.5, brown: true }); break;
      case 'takeoff': this.tone({ f0: 62, f1: 128, dur: 5.4, vol: 0.24, type: 'sawtooth', a: 1, hold: 3.8 }); this.noise({ f0: 260, f1: 700, dur: 5.4, vol: 0.7, brown: true, a: 1 }); break;
      case 'wave': for (let i = 0; i < 2; i++) this.tone({ at: i * 0.2, f0: 392 * (i ? 1.5 : 1), dur: 0.5, vol: 0.1, type: 'sawtooth', wet: 0.5 }); break;
      case 'boss': this.alarm(2.6); break;
      case 'tally': this.tone({ f0: 1200, dur: 0.05, vol: 0.05, type: 'square' }); break;
      case 'medal': [0, 4, 7, 12, 16].forEach((n, i) => { for (const k of [1, 2.01]) this.tone({ at: i * 0.11, f0: 392 * Math.pow(2, n / 12) * k, dur: 0.9, vol: 0.1 / k, type: 'triangle', wet: 0.5 }); }); break;
    }
  }
  /** Air-raid siren. */
  alarm(dur = 6) { const c = this.ctx, t = c.currentTime, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1, t + 0.5); g.gain.setValueAtTime(0.1, t + dur - 0.8); g.gain.linearRampToValueAtTime(0.0001, t + dur); f.connect(g); this.end(g, { wet: 0.5 }); for (const k of [1, 1.333]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(200 * k, t); for (let q = 0; q < dur; q += 2.6) { o.frequency.linearRampToValueAtTime(430 * k, t + q + 1.5); o.frequency.linearRampToValueAtTime(260 * k, t + q + 2.6); } o.connect(f); o.start(t); o.stop(t + dur); this.count(o); } }
  /** Radio chatter: a band-passed babble while a text is spoken. pitch: Hz */
  chatter(dur, pitch = 130, clean = false) {
    if (!this.ctx || !settings.radio || settings.sound <= 0) return; this.hush(); this.mul = 1; const c = this.ctx, t = c.currentTime, g = c.createGain(), bp = c.createBiquadFilter(), src = c.createOscillator(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), m = c.createGain(); src.type = 'sawtooth'; bp.type = 'bandpass'; bp.frequency.value = clean ? 1100 : 1500; bp.Q.value = clean ? 0.35 : 1.1; f1.type = f2.type = 'bandpass'; f1.Q.value = 5; f2.Q.value = 7; g.gain.value = 0; let q = t + 0.12; const end = t + dur;
    while (q < end - 0.1) { const L = 0.07 + R() * 0.12, gap = R() < 0.18 ? 0.16 + R() * 0.12 : 0.02; const up = 1 + (R() - 0.5) * 0.28 - (q - t) / dur * 0.1; src.frequency.setValueAtTime(pitch * up, q); src.frequency.linearRampToValueAtTime(pitch * up * (0.92 + R() * 0.14), q + L); f1.frequency.setTargetAtTime(280 + R() * 520, q, 0.02); f2.frequency.setTargetAtTime(900 + R() * 1500, q, 0.02); g.gain.setTargetAtTime(clean ? 0.55 : 0.75, q, 0.012); g.gain.setTargetAtTime(0.0, q + L, 0.018); q += L + gap; }
    src.connect(f1); src.connect(f2); f1.connect(m); f2.connect(m); m.connect(g); g.connect(bp); const o = c.createGain(); bp.connect(o); o.connect(this.out); src.start(t); src.stop(end); this.count(src); this.talk = { src, o };
    if (!clean) { this.noise({ f0: 2400, type: 'bandpass', dur: 0.09, vol: 0.12 }); this.noise({ at: dur, f0: 2100, type: 'bandpass', dur: 0.16, vol: 0.13 }); }
  }
  hush() { this.voice.stop(); if (!this.talk) return; const { src, o } = this.talk; this.talk = null; o.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); try { src.stop(this.ctx.currentTime + 0.1); } catch { /* already over */ } }

  /** Continuous engine note of the player's machine. engines: 1 or 2 */
  engine(on, p = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    if (!on) { if (this.eng) { const e = this.eng; this.eng = null; e.g.gain.setTargetAtTime(0, t, 0.12); setTimeout(() => e.all.forEach((s) => { try { s.stop(); s.disconnect(); } catch { /* gone */ } }), 700); } return; }
    if (!this.eng) {
      const g = c.createGain(), lp = c.createBiquadFilter(), all = [], os = []; g.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.8; const am = c.createGain(); am.gain.value = 0.75; for (const [k, ty, v] of [[1, 'sawtooth', 0.32], [0.5, 'square', 0.22], [1.506, 'sawtooth', 0.13], [2.01, 'triangle', 0.16], ...(p.engines > 1 ? [[1.022, 'sawtooth', 0.28], [0.511, 'square', 0.18]] : [])]) { const o = c.createOscillator(), a = c.createGain(); o.type = ty; o.frequency.value = 70 * k; a.gain.value = v; o.connect(a); a.connect(am); o.start(); os.push([o, k]); all.push(o); }
      const l = c.createOscillator(), lg = c.createGain(); l.type = 'sawtooth'; l.frequency.value = 23; lg.gain.value = 0.22; l.connect(lg); lg.connect(am.gain); l.start(); all.push(l); const n = c.createBufferSource(), nf = c.createBiquadFilter(), ng = c.createGain(); n.buffer = this.brown; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 420; nf.Q.value = 0.4; ng.gain.value = 0.6; n.connect(nf); nf.connect(ng); ng.connect(g); n.start(); all.push(n); am.connect(lp); lp.connect(g); g.connect(this.out); this.eng = { g, lp, os, l, nf, ng, all };
    }
    const e = this.eng, r = clamp(p.rpm ?? 1, 0.3, 1.8), k = 0.08; for (const [o, m] of e.os) o.frequency.setTargetAtTime(64 * r * m, t, k); e.l.frequency.setTargetAtTime(20 * r, t, k); e.lp.frequency.setTargetAtTime(330 + 330 * r * (p.boost ? 1.6 : 1), t, k); e.nf.frequency.setTargetAtTime(260 + 420 * r, t, k); e.ng.gain.setTargetAtTime(0.35 + 0.5 * clamp((p.speed || 100) / 160, 0, 1.4), t, k); e.g.gain.setTargetAtTime(p.dead ? 0.02 : 0.17 * (p.vol ?? 1), t, 0.12);
  }
}
