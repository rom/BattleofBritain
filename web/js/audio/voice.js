// Recorded speech: radio calls, talk in the cockpit and briefings. The recordings
// are clean; the radio, the intercom and the oxygen mask are added here.
import { settings } from '../settings.js';

const BASE = new URL('../../assets/voice/', import.meta.url), WAIT = 1500;
const curve = (() => { const c = new Float32Array(257); for (let i = 0; i < 257; i++) c[i] = Math.tanh((i / 128 - 1) * 2.4) * 0.82; return c; })();
const shape = {
  radio: { hp: 420, lp: 2900, mid: 7, vol: 1.15, drive: true, hiss: 0.028 },
  cabin: { hp: 210, lp: 4300, mid: 3.5, vol: 1.25, drive: false, hiss: 0 },
  room: { hp: 60, lp: 11000, mid: 0, vol: 1.05, drive: false, hiss: 0 },
};

export class Voice {
  constructor(sound) { this.sound = sound; this.files = new Map(); this.now = null; this.no = 0; }
  get on() { return !!this.sound.ctx && settings.radio && settings.voice > 0; }
  /** The file, fetched once. A file that could not be fetched is tried again the next time. */
  get(f) {
    let p = this.files.get(f); if (!p) { p = fetch(new URL(f + '.mp3', BASE)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null).then((b) => { if (!b) this.files.delete(f); return b; }); this.files.set(f, p); } return p;
  }
  /** Fetches many files, a few at a time, so that the first call is not late. */
  async preload(list) { if (!settings.radio || settings.voice <= 0) return; const q = [...list], work = async () => { while (q.length) await this.get(q.shift()); }; await Promise.all([work(), work(), work(), work()]); }
  /** Speaks. how: radio, cabin or room. Gives the length in seconds, 0 if there is
   *  nothing to play, or -1 if something else was said meanwhile. */
  async say(f, how = 'radio', vol = 1) {
    this.sound.hush(); const no = this.no; if (!this.on) return 0; const c = this.sound.ctx;
    const buf = await Promise.race([this.get(f).then((b) => b && c.decodeAudioData(b.slice(0))).catch(() => null), new Promise((r) => { setTimeout(r, WAIT, null); })]); if (no !== this.no) return -1; if (!buf) return 0;
    const S = shape[how], t = c.currentTime, lead = how === 'radio' ? 0.07 : 0.01, node = (type, freq, q, gain) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = freq; n.Q.value = q; if (gain) n.gain.value = gain; return n; };
    const src = c.createBufferSource(), g = c.createGain(), ear = c.createAnalyser(); src.buffer = buf; ear.fftSize = 512; g.gain.value = S.vol * vol; const line = [src, node('highpass', S.hp, 0.8), node('lowpass', S.lp, 0.8)]; if (S.mid) line.push(node('peaking', 1700, 0.9, S.mid)); if (S.drive) { const w = c.createWaveShaper(); w.curve = curve; line.push(w); } line.push(ear, g, this.sound.voiceOut); line.reduce((a, b) => { a.connect(b); return b; });
    if (how === 'room') { const w = c.createGain(); w.gain.value = 0.1; g.connect(w); w.connect(this.sound.vrev); }
    const all = [src]; src.start(t + lead); const len = buf.duration + lead;
    if (S.hiss) { const n = c.createBufferSource(), h = c.createGain(), b = node('bandpass', 2000, 0.7); n.buffer = this.sound.white; n.loop = true; h.gain.setValueAtTime(0.16 * vol, t); h.gain.setTargetAtTime(S.hiss * vol, t + 0.03, 0.02); h.gain.setValueAtTime(0.13 * vol, t + len + 0.03); h.gain.setTargetAtTime(0.0001, t + len + 0.09, 0.02); n.connect(b); b.connect(h); h.connect(this.sound.voiceOut); n.start(t, Math.random()); n.stop(t + len + 0.2); all.push(n); }
    const me = this.now = { all, g, ear, end: t + len }; src.onended = () => { if (this.now === me) { this.now = null; this.sound.talking(false); } }; this.sound.talking(true); return len;
  }
  get speaking() { return !!this.now; }
  /** How far the mouth is open, 0 to 1; -1 when nobody speaks. */
  level() { const n = this.now; if (!n) return -1; const d = this.data ||= new Uint8Array(512); n.ear.getByteTimeDomainData(d); let s = 0; for (const v of d) s += (v - 128) ** 2; return Math.min(1, Math.sqrt(s / 512) / 38); }
  stop() { this.no++; const n = this.now; if (!n) return; this.now = null; const t = this.sound.ctx.currentTime; n.g.gain.setTargetAtTime(0, t, 0.02); for (const s of n.all) try { s.stop(t + 0.1); } catch { /* already over */ } this.sound.talking(false); }
}
