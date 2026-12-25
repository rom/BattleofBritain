// Orchestral music, composed and synthesised on the fly. Every mission, menu
// and film has its own piece: key, tempo, style, chords and a theme that is
// written by a seeded composer, so it always sounds the same for one mission.
import { rng } from '../util.js';

const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10], DOR = [0, 2, 3, 5, 7, 9, 10], HAR = [0, 2, 3, 5, 7, 8, 11];
const PROG = {
  hero: [[0, 0, 3, 4, 0, 5, 3, 4], [5, 3, 0, 4, 5, 3, 4, 4]], march: [[0, 4, 0, 4, 3, 0, 4, 0], [3, 3, 0, 0, 1, 4, 0, 4]], chase: [[0, 0, 5, 6, 0, 0, 3, 4], [3, 6, 2, 5, 1, 4, 0, 4]], tense: [[0, 0, 5, 5, 3, 3, 4, 4], [0, 6, 5, 4, 0, 6, 1, 4]],
  night: [[0, 5, 3, 4, 0, 5, 1, 4], [3, 0, 3, 4, 5, 3, 4, 4]], swing: [[0, 5, 1, 4, 0, 5, 1, 4], [3, 3, 0, 5, 1, 1, 4, 4]], hymn: [[0, 3, 0, 4, 5, 3, 4, 0], [3, 0, 1, 4, 5, 1, 4, 0]], boss: [[0, 0, 1, 1, 0, 0, 4, 4], [5, 5, 4, 4, 5, 5, 4, 4]],
};
// style, key (MIDI), scale, tempo, seed
const T = (style, key, sc, bpm, seed, o = {}) => ({ style, key, sc, bpm, seed, ...o });
export const TRACKS = {
  title: T('hero', 58, MAJ, 104, 11, { soft: true }), menu: T('swing', 60, MAJ, 122, 3), map: T('night', 57, DOR, 88, 8), briefing: T('tense', 55, MIN, 76, 5, { quiet: true }), win: T('hymn', 60, MAJ, 84, 17), lose: T('night', 52, MIN, 62, 23), medals: T('march', 58, MAJ, 108, 29), scramble: T('chase', 57, MIN, 152, 41), boss: T('boss', 50, HAR, 148, 66),
  r1: T('hero', 58, MAJ, 126, 101), r2: T('chase', 57, MIN, 148, 102), r3: T('tense', 52, MIN, 116, 103), r4: T('march', 55, MAJ, 120, 104), r5: T('chase', 50, DOR, 144, 105), r6: T('hero', 60, MAJ, 132, 106), r7: T('chase', 55, MIN, 156, 107), r8: T('tense', 53, MIN, 128, 108), r9: T('night', 50, MIN, 112, 109, { drums: true }), r10: T('hero', 62, MAJ, 138, 110, { grand: true }),
  e1: T('march', 57, MIN, 122, 201), e2: T('chase', 52, MIN, 146, 202), e3: T('tense', 55, HAR, 118, 203), e4: T('chase', 58, DOR, 150, 204), e5: T('hero', 53, MIN, 134, 205), e6: T('boss', 52, HAR, 132, 206), e7: T('march', 50, DOR, 126, 207), e8: T('chase', 56, MIN, 158, 208), e9: T('night', 54, MIN, 116, 209, { drums: true }), e10: T('hero', 57, MIN, 140, 210, { grand: true }),
  b1: T('march', 53, MAJ, 112, 301), b2: T('boss', 55, MIN, 126, 302), b3: T('tense', 50, DOR, 114, 303), b4: T('chase', 53, MIN, 142, 304), b5: T('hero', 55, MIN, 130, 305), b6: T('boss', 57, HAR, 136, 306), b7: T('chase', 51, DOR, 152, 307), b8: T('night', 49, MIN, 96, 308), b9: T('tense', 51, HAR, 120, 309), b10: T('boss', 53, HAR, 140, 310, { grand: true }),
  free: T('hero', 59, MAJ, 130, 401), scroll: T('chase', 59, MIN, 150, 402), iso: T('chase', 54, DOR, 146, 403), gunner: T('boss', 56, MIN, 134, 404), bomb: T('night', 56, DOR, 104, 405, { drums: true }),
};
const RHY = [[4, 4, 4, 4], [6, 2, 4, 4], [4, 2, 2, 8], [8, 4, 4], [3, 3, 2, 8], [6, 2, 8], [4, 4, 8], [2, 2, 4, 6, 2], [12, 4], [3, 1, 4, 4, 4]];
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Writes the piece: a list of [step, instrument, midi, length, velocity] per bar. */
export function compose(tr) {
  const r = rng(tr.seed * 7919), S = tr.sc, deg = (d) => tr.key + S[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7), P = PROG[tr.style], bars = [];
  const mel = (chords, hi) => { // a theme: chord tones on the beats, steps in between, second half answers the first
    const a = [], n = chords.length; let d = r.pick([2, 4, 7]) + hi; const rh = [r.pick(RHY), r.pick(RHY)], shape = [r.int(-2, 2), r.int(-2, 3), r.int(-3, 2)];
    for (let b = 0; b < n; b++) { const c = chords[b], R = b === n - 1 ? [12, 4] : rh[b % 2]; let s = 0; const bar = []; R.forEach((L, i) => { const target = Math.round(d * 0.65 + (4 + hi) * 0.35) + shape[(i + (b >> 1)) % 3]; if (s % 8 === 0) { let best = c, bd = 99; for (let o = -7; o <= 14; o += 7) for (const q of [0, 2, 4]) { const x = c + q + o, e = Math.abs(x - target) + (Math.abs(x - 4 - hi) > 6 ? 5 : 0); if (e < bd) { bd = e; best = x; } } d = best; } else d += Math.sign(target - d) || r.sign(); bar.push([s, d, L]); s += L; }); a.push(b === n - 1 ? bar.slice(0, 1) : bar); }
    return a;
  };
  const A = mel(P[0], 0), B = mel(P[1], 2), form = [[0, null], [0, A], [0, A], [1, B], [0, A], [1, B]];
  form.forEach(([pi, m], sec) => P[pi].forEach((c, b) => { if (sec === 0 && b >= 4) return; const ev = [], add = (s, ins, midi, len, v) => ev.push([s, ins, midi, len, v]); const last = b === P[pi].length - 1, full = sec >= 2, st = tr.style; const v = (tr.soft || tr.quiet ? 0.75 : 1);
    const tri = [0, 2, 4].map((q) => deg(c + q)), root = deg(c) - 24, low = root < 31 ? root + 12 : root;
    if (st === 'swing') { [0, 4, 8, 12].forEach((s, i) => add(s, 'pizz', low + [0, S[2], 7, S[2]][i] + 12, 3, 0.75)); for (const s of [0, 4, 7, 8, 12, 15]) add(s, 'hat', 0, 1, s % 8 === 4 ? 0.5 : 0.3); add(4, 'brush', 0, 2, 0.5); add(12, 'brush', 0, 2, 0.5); for (const s of r() < 0.5 ? [2, 10] : [6, 14]) for (const q of tri) add(s, 'piano', q, 2, 0.32); }
    else if (st === 'chase' || st === 'boss') { const pat = st === 'boss' ? [0, 0, 1, 0, 0, 1, 0, 0] : [0, 2, 0, 3, 0, 2, 0, 1]; for (let i = 0; i < 16; i += tr.bpm > 140 && st === 'chase' ? 2 : 1) { if (st === 'boss' && i % 4 === 3) continue; add(i, 'spic', st === 'boss' ? low + 12 + pat[i >> 1] : [low + 12, deg(c + 2) - 12, low + 24, deg(c + 4) - 12][pat[(i >> 1) % 8]], 1.4, i % 4 ? 0.5 : 0.8); } for (const s of [0, 6, 10]) add(s, 'drum', low, 3, s ? 0.55 : 0.9); for (const s of full ? [4, 12, 13, 14, 15] : [4, 12]) add(s, 'snare', 0, 1, s % 4 ? 0.28 : 0.55); if (full || st === 'boss') for (const q of tri) add(0, 'pad', q, 15, 0.35); if (st === 'boss') for (const q of [low + 12, low + 19]) { add(0, 'horn', q, 3, 0.75); add(6, 'horn', q + (b % 2 ? 1 : 0), 6, 0.7); } }
    else if (st === 'march') { [0, 8].forEach((s, i) => add(s, 'tuba', low + 12 + (i ? 7 : 0), 3, 0.8)); for (const s of [4, 12]) for (const q of tri) add(s, 'horn', q - 12, 2, 0.35); for (const s of [0, 3, 4, 6, 7, 8, 11, 12, 14, 15]) add(s, 'snare', 0, 1, s % 4 ? 0.2 : 0.42); add(0, 'drum', low, 3, 0.8); if (b === 0 && sec) add(0, 'cym', 0, 8, 0.5); }
    else if (st === 'tense') { for (let i = 0; i < 16; i += 2) add(i, 'spic', low + 12 + (i === 6 || i === 14 ? 1 : 0), 1.5, 0.45); for (const q of tri) add(0, 'pad', q, 16, 0.42); add(0, 'drum', low, 4, 0.7); if (full && !tr.quiet) for (const s of [6, 7, 14, 15]) add(s, 'snare', 0, 1, 0.25); if (b % 4 === 3) add(8, 'drum', low, 4, 0.5); }
    else { for (const q of tri) add(0, 'pad', q - (st === 'night' ? 0 : 12), 16, 0.5); add(0, 'bass', low + 12, 15, 0.6); if (st === 'hero') { add(0, 'drum', low, 4, 0.8); add(8, 'drum', low + 7, 4, 0.5); if (full && !tr.soft) { for (const s of [0, 3, 4, 8, 11, 12]) add(s, 'snare', 0, 1, 0.3); for (let i = 0; i < 16; i += 2) add(i, 'spic', deg(c + [0, 2, 4, 2, 7, 4, 2, 4][i >> 1]), 1.6, 0.4); } if (b === 0) add(0, 'cym', 0, 10, 0.55); } else { for (let i = 0; i < 16; i += 2) add(i, 'piano', deg(c + [0, 4, 7, 9, 7, 4, 2, 4][i >> 1]) - (st === 'hymn' ? 12 : 0), 4, 0.34); if (tr.drums) for (const s of [0, 6, 8, 14]) add(s, 'drum', low, 3, s ? 0.4 : 0.75); } }
    if (m) { const lead = { hero: 'brass', march: 'brass', chase: sec === 3 || sec === 5 ? 'strings' : 'brass', tense: 'strings', night: 'reed', swing: sec === 3 ? 'reed' : 'mute', hymn: 'strings', boss: 'brass' }[st]; for (const [s, d, L] of m[b]) { let q = deg(d) + (st === 'boss' ? 0 : 12); if (q > 83) q -= 12; add(s, lead, q, L * 0.94, 0.8 * v); if ((tr.grand || sec === 4) && lead === 'brass' && L >= 4) add(s, 'horn', deg(d - 2) + (st === 'boss' ? 0 : 12), L * 0.9, 0.5 * v); if (sec === 4 && st !== 'swing') add(s, 'strings', q + 12, L * 0.9, 0.32 * v); } }
    if (last && st !== 'swing') for (let i = 8; i < 16; i++) add(i, 'snare', 0, 1, 0.12 + (i - 8) * 0.045);
    bars.push(ev); }));
  return bars;
}

export class Music {
  constructor(sound) { this.s = sound; this.name = ''; this.timer = 0; this.level = 1; }
  /** Starts a piece (no-op when it already plays); null stops the music. */
  play(name) {
    if (name && !TRACKS[name]) name = 'free'; if (name === this.name) return; this.name = name; const c = this.s.ctx; if (!c) return; this.stop(name ? 0.5 : 1.2); if (!name) return;
    const tr = TRACKS[name]; this.cache ||= new Map(); if (!this.cache.has(name)) this.cache.set(name, compose(tr)); const bus = c.createGain(), dry = c.createGain(); bus.gain.setValueAtTime(0.0001, c.currentTime); bus.gain.linearRampToValueAtTime(tr.quiet ? 0.55 : 0.85, c.currentTime + 0.4); bus.connect(this.s.musicOut); const w = c.createGain(); w.gain.value = 0.42; bus.connect(w); w.connect(this.s.mrev); void dry; this.cur = { bus, w, bars: this.cache.get(name), b: 0, t: c.currentTime + 0.12, step: 60 / tr.bpm / 4, swing: tr.style === 'swing' }; clearInterval(this.timer); this.timer = setInterval(() => this.pump(), 90); this.pump();
  }
  /** Called when the audio context starts after the first click. */
  resume() { const n = this.name; if (n && !this.cur) { this.name = ''; this.play(n); } }
  stop(fade = 0.6) { clearInterval(this.timer); const q = this.cur; if (!q) return; this.cur = null; const t = this.s.ctx.currentTime; q.bus.gain.cancelScheduledValues(t); q.bus.gain.setTargetAtTime(0, t, fade / 3); setTimeout(() => { q.bus.disconnect(); q.w.disconnect(); }, fade * 1000 + 1500); }
  pump() { const q = this.cur, c = this.s.ctx; if (!q) return; if (c.state !== 'running') return; if (q.t < c.currentTime - 0.3) q.t = c.currentTime + 0.05; while (q.t < c.currentTime + 0.35) { this.bar(c, q.bus, q.bars[q.b], q.t, q.step, q.swing); q.t += q.step * 16; q.b++; if (q.b >= q.bars.length) q.b = 4; } }
  bar(c, out, ev, t, st, swing) { for (const [s, ins, m, L, v] of ev) this.note(c, out, ins, t + (s + (swing && s % 4 === 2 ? 0.66 : swing && s % 4 === 3 ? 0.2 : 0)) * st, m, L * st, v); }
  note(c, out, ins, t, m, L, v) {
    const g = c.createGain(); g.connect(out); const f = hz(m), P = g.gain, osc = (type, fr, vol, det = 0, dst = g) => { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.value = fr; o.detune.value = det; a.gain.value = vol; o.connect(a); a.connect(dst); return o; }, go = (l, end) => { l.forEach((o) => { o.start(t); o.stop(end); }); l[0].onended = () => g.disconnect(); };
    const lp = (f0, f1, ta, q = 0.7) => { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.linearRampToValueAtTime(f1, t + ta); b.connect(g); return b; }, env = (a, vol, rel, sus = vol) => { P.setValueAtTime(0.0001, t); P.linearRampToValueAtTime(vol, t + a); if (sus !== vol) P.linearRampToValueAtTime(sus, t + a + 0.12); P.setValueAtTime(sus, Math.max(t + a + 0.13, t + L - 0.02)); P.linearRampToValueAtTime(0.0001, Math.max(t + a + 0.14, t + L) + rel); return Math.max(t + a + 0.14, t + L) + rel + 0.02; };
    const vib = (l, d, after = 0.18) => { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = 5.3; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(d, t + after + 0.25); o.connect(a); for (const q of l) a.connect(q.detune); return o; }, nz = (type, fr, q, vol, dur, brown) => { const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = brown ? this.s.brown : this.s.white; s.loop = true; b.type = type; b.frequency.value = fr; b.Q.value = q; s.connect(b); b.connect(g); P.setValueAtTime(vol, t); P.exponentialRampToValueAtTime(0.0001, t + dur); s.start(t, (m * 0.37 + t) % 1.5); s.stop(t + dur + 0.02); s.onended = () => g.disconnect(); };
    switch (ins) {
      case 'brass': { const b = lp(f * 1.5, f * (3.5 + 3 * v), 0.07, 1), l = [osc('sawtooth', f, 0.5, -6, b), osc('sawtooth', f, 0.5, 6, b), osc('square', f, 0.14, 0, b)]; if (L > 0.35) l.push(vib(l, 9)); go(l, env(0.035, 0.17 * v, 0.09, 0.13 * v)); break; }
      case 'horn': { const b = lp(f * 1.2, f * 3, 0.1), l = [osc('sawtooth', f, 0.5, -4, b), osc('triangle', f, 0.8, 3, b)]; go(l, env(0.05, 0.12 * v, 0.12)); break; }
      case 'tuba': { const b = lp(f * 2, f * 4, 0.04), l = [osc('sawtooth', f, 0.6, 0, b), osc('triangle', f, 0.9, 0, b)]; go(l, env(0.02, 0.2 * v, 0.07)); break; }
      case 'strings': { const b = lp(1200, 3200, 0.2), l = [-9, 0, 8].map((d) => osc('sawtooth', f, 0.33, d, b)); l.push(vib(l, 11, 0.1)); go(l, env(0.07, 0.17 * v, 0.16)); break; }
      case 'pad': { const b = lp(500, 1100, L * 0.6), l = [-7, 7].map((d) => osc('sawtooth', f, 0.5, d, b)); go(l, env(0.22, 0.1 * v, 0.35)); break; }
      case 'spic': { const b = lp(2600, 500, 0.12), l = [osc('sawtooth', f, 0.6, -5, b), osc('sawtooth', f, 0.6, 5, b)]; P.setValueAtTime(0.0001, t); P.linearRampToValueAtTime(0.16 * v, t + 0.008); P.exponentialRampToValueAtTime(0.0001, t + 0.16); go(l, t + 0.18); break; }
      case 'bass': { const b = lp(420, 260, 0.3), l = [osc('sawtooth', f, 0.6, 0, b), osc('sine', f, 0.8, 0, b)]; go(l, env(0.04, 0.17 * v, 0.15)); break; }
      case 'pizz': { const l = [osc('triangle', f, 1), osc('sine', f * 2, 0.25)]; P.setValueAtTime(0.0001, t); P.linearRampToValueAtTime(0.3 * v, t + 0.006); P.exponentialRampToValueAtTime(0.0001, t + 0.34); go(l, t + 0.36); break; }
      case 'piano': { const l = [osc('triangle', f, 0.8), osc('sine', f * 2, 0.3, 3), osc('sine', f * 3.01, 0.1)]; P.setValueAtTime(0.0001, t); P.linearRampToValueAtTime(0.18 * v, t + 0.004); P.exponentialRampToValueAtTime(0.0001, t + 0.9); go(l, t + 0.92); break; }
      case 'reed': { const b = lp(f * 3, f * 5, 0.1), l = [osc('square', f, 0.5, 0, b), osc('triangle', f, 0.4, 2, b)]; l.push(vib(l, 12, 0.2)); go(l, env(0.04, 0.11 * v, 0.1)); break; }
      case 'mute': { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = Math.min(4000, f * 3.2); b.Q.value = 1.1; b.connect(g); const l = [osc('sawtooth', f, 0.8, -4, b), osc('sawtooth', f, 0.8, 5, b)]; l.push(vib(l, 14, 0.12)); go(l, env(0.025, 0.24 * v, 0.07)); break; }
      case 'drum': { const o = osc('sine', f * 1.0, 1); let q = f; while (q > 75) q /= 2; while (q < 42) q *= 2; o.frequency.setValueAtTime(q * 1.7, t); o.frequency.exponentialRampToValueAtTime(q, t + 0.06); P.setValueAtTime(0.42 * v * this.level, t); P.exponentialRampToValueAtTime(0.0001, t + 0.55); go([o], t + 0.57); break; }
      case 'snare': { const o = osc('triangle', 190, 0.4); nz('highpass', 1500, 0.5, 0.2 * v * this.level, 0.13); o.start(t); o.stop(t + 0.09); break; }
      case 'brush': nz('bandpass', 3800, 0.6, 0.1 * v, 0.16); break;
      case 'hat': nz('highpass', 7500, 0.7, 0.1 * v, 0.06); break;
      case 'cym': nz('highpass', 4800, 0.4, 0.13 * v, 1.7); break;
    }
  }
}
