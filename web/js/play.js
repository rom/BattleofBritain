// One flight: runs the simulation in fixed steps, feeds it with commands
// (own, from the net, or from the autopilot), and turns what happens into
// pictures, sounds, radio calls and instruments.
import { clamp, wrap } from './util.js';
import { DT, Sim } from './sim/sim.js';
import { autopilot } from './sim/ai.js';
import { PLANES } from './data/planes.js';
import { Guest, command, pack, packInput } from './net.js';
import { num, t } from './i18n.js';
import { settings } from './settings.js';
import { CABIN, ROLES, clip, person } from './data/voice.js';

const PITCH = { hale: 205, ashford: 138, nowak: 122, cartwright: 104, kestrel: 128, brenner: 134, lindner: 100, voss: 96, falkenried: 112, 'you-raf': 126, 'you-lw': 127 };
export const pitchOf = (n) => PITCH[n] || 125;
const NEVER = {};

export class Play {
  /** o: { mission, difficulty, players, endless, wing, seed, local, demo, me, net, title, onEnd, onPause } */
  constructor(app, o) {
    this.app = app; this.o = o; this.acc = 0; this.paused = false; this.over = false; this.cmd = []; this.pending = [{}, {}]; this.said = {}; this.lastLine = {}; this.queue = []; this.prio = 0; this.quiet = 0; this.sendT = 0; this.out = []; this.name = o.mission.music || o.mission.id; this.time = 0; this.slow = 0;
    const so = { mission: o.mission, difficulty: o.difficulty, seed: o.seed ?? (Math.random() * 1e9) | 0, players: o.players, endless: o.endless, wing: o.wing }; this.me = o.me || 0;
    if (o.net && !o.net.isHost) { this.guest = new Guest(so, this.me); this.sim = this.guest.sim; } else this.sim = new Sim(so);
    this.who = o.local === 2 ? [0, 1] : [this.me]; this.demo = !!o.demo; if (o.demo) this.sim.god = false;
    const S = app.stage; app.cinema.clear(); app.cinema.kind = ''; S.view = settings.view; S.look = [0, 0]; S.noShake = !settings.shake; S.load(this.sim); app.hud.reset(this.sim); this.setView(); app.engine.final.uniforms.expo.value = S.sky.p.expo * (this.sim.kind === 'bomb' && ['dusk', 'night'].includes(o.mission.sky) ? 1.55 : 1);
    app.input.begin(o.demo ? 'menu' : this.sim.kind, o.local === 2); if (o.demo) app.input.mode = 'menu'; app.touch.show(this.sim.kind, !o.demo && app.useTouch()); app.input.touch = app.touch; this.music();
    if (!o.demo) app.hud.banner(o.title || t(`missions.${o.mission.id}.0`), o.endless ? t('kinds.' + this.sim.kind) : t(`missions.${o.mission.id}.2`), 3.6); this.preload(); this.sayLater = setTimeout(() => this.say('start', 2), 1500);
  }
  get raf() { return this.sim.side === 'raf'; }
  music() { const m = this.o.mission; this.app.music.play(this.demo ? 'title' : this.sim.boss ? 'boss' : m.quick ? this.sim.kind : m.music || m.id); }
  setView() { const v = this.app.stage.view; this.app.hud.cockpit = v === 'cockpit'; }

  get crewed() { const p = this.sim.players[this.me]; return this.sim.kind === 'gunner' || this.sim.kind === 'bomb' || (p && PLANES[p.type].crew > 1); }
  get lead() { return this.o.mission.speaker || (this.raf ? 'hale' : 'voss'); }
  /** Fetches the recordings this flight can need. */
  preload() { for (const r of ['lead', 'mate', 'crew']) this.app.hud.face(person(this.raf ? 'raf' : 'lw', r, this.lead, this.crewed)); const side = this.raf ? 'raf' : 'lw', out = []; for (const [kind, L] of Object.entries(ROLES[side])) L.forEach((x, i) => { if (Array.isArray(x)) x.forEach((r, j) => out.push(clip(person(side, r, this.lead, this.crewed), kind, i, j))); else out.push(clip(person(side, x, this.lead, this.crewed), kind, i)); }); this.app.sound.voice.preload(out); }
  /** Something is said: on the radio, or inside the aircraft. A line may be an
   *  exchange between two people. prio: a new call replaces one of lower priority;
   *  2 and more ignore the pauses between calls. */
  say(kind, prio = 0) {
    const now = this.time, last = this.said[kind] ?? -99; if (this.over || (prio < 2 && (now - last < 14 || now < this.quiet))) return false; if (this.talking && prio < this.prio) return false;
    const side = this.raf ? 'raf' : 'lw', list = t(`radio.${side}.${kind}`), roles = ROLES[side][kind]; if (!Array.isArray(list) || !roles) return false;
    let i = Math.floor(Math.random() * list.length); if (i === this.lastLine[kind]) i = (i + 1) % list.length; this.lastLine[kind] = i; this.said[kind] = now; this.prio = prio; this.quiet = now + 5;
    const pair = Array.isArray(roles[i]), who = (r) => person(side, r, this.lead, this.crewed), how = CABIN.has(kind) ? 'cabin' : 'radio';
    this.queue = pair ? roles[i].map((r, j) => ({ who: who(r), text: list[i][j], file: clip(who(r), kind, i, j), how })) : [{ who: who(roles[i]), text: list[i], file: clip(who(roles[i]), kind, i), how: how === 'radio' && roles[i] === 'you' && ['hurt', 'flak'].includes(kind) ? 'cabin' : how }]; this.speakNext(); return true;
  }
  async speakNext() {
    const q = this.queue.shift(); if (!q) return; const no = this.talkNo = (this.talkNo || 0) + 1, { sound, hud } = this.app; this.until = Infinity;
    const got = await sound.voice.say(q.file, q.how, this.demo ? 0.55 : 1); if (this.over || no !== this.talkNo) return; if (got < 0) { this.until = this.time; return; } const dur = got > 0 ? got : clamp(0.9 + q.text.length * 0.045, 1.4, 4.2);
    hud.radio(q.who, q.text, dur); if (got === 0 && !this.demo) sound.chatter(dur, pitchOf(q.who)); this.until = this.time + dur + 0.2; this.quiet = Math.max(this.quiet, this.until + 2);
  }
  get talking() { return this.time < (this.until ?? -1) || !!this.queue.length; }
  /** Continues an exchange, and fills quiet moments with small talk. */
  talk() {
    if (this.queue.length) { if (this.time >= (this.until ?? 0)) this.speakNext(); return; } if (this.talking || this.time < this.quiet) { this.idle = this.time + 7 + Math.random() * 9; return; }
    const p = this.sim.players[this.me]; if (this.time < (this.idle ?? 12) || this.sim.state !== 'play' || !(p?.hp > 0)) return; this.idle = this.time + 8; if (!settings.banter) return;
    const foes = this.sim.planes.filter((e) => e.side !== p.side && e.hp > 0 && !(e.wait > 0) && Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z) < 1500).length, r = Math.random(); this.say(foes > 2 || r < 0.3 ? 'solo' : !this.raf && this.crewed && r < 0.75 ? 'crew' : 'chat', 0);
  }
  near(e) { const p = this.sim.players[this.me], d = Math.hypot(e.x - p.x, (e.y ?? p.y) - p.y, e.z - p.z), y = this.sim.kind === 'gunner' ? this.sim.rail.yaw + Math.PI + (p.gy || 0) : p.yaw; return { vol: clamp(1.15 - d / (this.sim.railed ? 900 : 2600), 0, 1) ** 1.6, pan: clamp(Math.sin(wrap(Math.atan2(e.x - p.x, -(e.z - p.z)) - y)) * Math.min(1, d / 120), -0.9, 0.9) }; }
  own(n) { return n !== undefined && this.who.includes(n); }

  event(e) {
    const { stage, sound, hud, input } = this.app, s = this.sim, sfx = (n, o = {}) => { if (!this.demo || settings.sound) sound.play(n, this.demo ? { ...o, vol: (o.vol ?? 1) * 0.45 } : o); }; stage.event(e, s); const at = e.x !== undefined ? this.near(e) : NEVER;
    switch (e.type) {
      case 'gun': { if (this.own(e.player)) { sfx(e.cannon ? 'cannon' : 'mg', { k: e.player }); if (this.time - (this.rum || 0) > 0.12) { this.rum = this.time; input.rumble(0.18, 70); } } else { const p = s.planes.find((q) => q.id === e.id); if (p) { const n = this.near(p); sfx(e.cannon ? 'cannon' : 'mg', { vol: n.vol * 0.45, pan: n.pan, k: 'x' }); } } break; }
      case 'spark': if (this.own(e.player)) sfx('hit', at); break;
      case 'hurt': { if (!this.own(e.player)) break; sfx('hurt'); input.rumble(0.6, 140); const p = s.players[e.player], f = s.planes.find((q) => q.id === e.from) || s.ground.find((q) => q.id === e.from); if (f) { const yaw = s.kind === 'gunner' ? s.rail.yaw + Math.PI + (p.gy || 0) : p.yaw; hud.hurt(e.player, wrap(Math.atan2(f.x - p.x, -(f.z - p.z)) - yaw) - Math.PI / 2); } if (p.hp < p.max * 0.35 && p.hp > 0) this.say('hurt', 1); break; }
      case 'explode': sfx('boom', { ...at, size: e.size }); if (e.sea) sfx('splash', at); break;
      case 'bomb': sfx(e.sea ? 'splash' : 'boom', { ...at, size: 1.2 }); if (e.sea) sfx('boom', { ...at, vol: at.vol * 0.6, size: 0.7 }); break;
      case 'ground': sfx('boom', { ...at, size: e.boss ? 3 : 1.6 }); if (!e.boss && this.time - (this.dropped ?? -99) < 9) this.say('hit', 1); break;
      case 'flak': sfx('flak', at); if (at.vol > 0.7 && this.time - (this.said.flak ?? -99) > 45) this.say('flak', 0); break; case 'aagun': sfx('aa', { ...at, vol: at.vol * (e.big ? 1 : 0.6) }); break;
      case 'drop': if (this.own(e.player)) { sfx('whistle', { vol: 0.8 }); this.dropped = this.time; this.say('bombs', 0); } break; case 'siren': sfx('stuka', at); if (this.raf) this.say('stuka', 1); break;
      case 'trick': if (this.own(e.player)) sfx('trick'); break; case 'overheat': if (this.own(e.player)) { sfx('heat'); this.say('heat', 1); } break;
      case 'pickup': if (this.own(e.player)) { sfx('pickup'); hud.score({ x: e.x, y: e.y + 6, z: e.z, v: 0, text: t('hud.pick.' + e.kind) }); } break;
      case 'special': sfx('special'); this.say('special', 1); input.rumble(0.8, 300); break;
      case 'down': if (e.player === undefined && e.kind && PLANES[e.kind] && !s.players.some((p) => p.side === PLANES[e.kind].side) && !e.boss) this.say('down'); break;
      case 'playerdown': if (this.own(e.player)) { input.rumble(1, 500); this.say('lost', 2); sound.engine(false); } break;
      case 'lostally': this.lostAllies = (this.lostAllies || 0) + 1; this.say('ally', 1); break; case 'score': hud.score(e); break;
      case 'wave': if (e.i > 1 && !e.msg) { sfx('wave'); this.say(!this.raf && s.kind === 'gunner' ? 'gwave' : 'wave', 0); } break;
      case 'loop': if (e.n) hud.banner(t('hud.loop', { n: e.n }), '+' + num(1000), 2.2); sfx('medal'); break;
      case 'boss': this.bossName = e.name; hud.banner(t('bosses.' + e.name), t('hud.boss'), 3, hud.k.accent); hud.bossHp = 1; if (!this.demo) sfx('boss'); this.say('boss', 3); this.music(); break;
      case 'bossdown': this.beaten = this.bossName; this.say('bossdown', 3); setTimeout(() => { if (!this.over && this.app.play === this) this.music(); }, 3500); break;
      case 'order': hud.banner('', t('hud.order.' + e.order), 1.8); sfx('move'); this.say(e.order, 2); break; case 'formation': hud.banner('', t('hud.form.' + e.form), 1.8); sfx('move'); this.say(e.form, 2); break;
      case 'end': if (this.demo) break; hud.banner(t(e.state === 'won' ? 'hud.won' : 'hud.lost'), '', 4, e.state === 'won' ? hud.k.good : hud.k.warn); this.app.music.play(e.state === 'won' ? 'win' : 'lose'); if (!this.talking) this.say(e.state === 'won' ? 'home' : 'fail', 3); break;
    }
  }

  command(i) {
    const q = this.app.input.read(i), e = this.pending[i]; for (const k of ['trick', 'order', 'formation']) if (q[k]) e[k] = true;
    if (q.view && this.sim.kind === 'free') { this.app.stage.view = this.app.stage.view === 'chase' ? 'cockpit' : 'chase'; this.setView(); }
    if (i === 0) { const L = q.lookAt || [0, 0]; this.app.stage.look = this.sim.kind === 'free' ? (q.back ? [Math.PI, 0] : [L[0] * 2.4, L[1] * 1]) : [0, 0]; this.app.hud.back = Math.abs(this.app.stage.look[0]) > 0.7; }
    if (this.o.net && !this.o.net.isHost) q.order = q.formation = false; return q;
  }
  inputs(first) {
    const n = this.sim.players.length, out = []; if (this.demo) { for (let i = 0; i < n; i++) out.push(autopilot(this.sim, i)); return out; }
    for (let i = 0; i < n; i++) { const own = this.who.indexOf(i); if (this.paused) { out.push(i === this.me ? {} : this.remote(i, first)); continue; } if (own < 0) { out.push(this.remote(i, first)); continue; } const e = this.pending[own], q = { ...this.cmd[own], trick: first && !!e.trick, order: first && !!e.order, formation: first && !!e.formation }; if (first) this.pending[own] = {}; out.push(q); } return out;
  }
  remote(i, first) { const r = this.remotes?.[i]; if (!r) return autopilot(this.sim, i); const q = { ...r, trick: r.trick && first }; if (first) r.trick = false; return q; }
  /** Commands of a guest (host only); null: the pilot has left. */
  fromPeer(i, d) { this.remotes ||= {}; const q = d && command(d); if (q && this.remotes[i]?.trick) q.trick = true; this.remotes[i] = q || null; }

  frame(dt, raw) {
    const { app, sim } = this, { input, hud, stage, sound } = app; this.time += this.paused && !this.o.net ? 0 : dt; const run = !this.paused || this.o.net;
    if (!this.demo && !this.paused) { if (input.paused()) { input.flush(); this.o.onPause(); return; } this.who.forEach((_, k) => { this.cmd[k] = this.command(k); }); } input.flush();
    if (run) {
      this.acc = Math.min(this.acc + dt, 0.1); let first = true; while (this.acc >= DT) { this.acc -= DT; const I = this.inputs(first); if (this.guest) { this.guest.step(I[this.me] || {}, DT); if (first && I[this.me]?.trick) this.trickOut = true; } else sim.step(I); first = false; for (const e of sim.events) { this.event(e); if (this.o.net?.isHost) this.out.push(e); } sim.events.length = 0; }
      if (this.sim.kind === 'gunner' && !this.paused) { const p = sim.players[this.me]; input.syncAim(p.gy, p.gp); }
      if (this.o.net) this.sync(dt);
    }
    stage.frame(sim, run ? dt : 0, run ? this.acc : 0, this.who); this.instruments(dt);
    if (!this.demo) this.motor(sound); hud.draw(sim, { stage, who: this.who, touch: app.touch.on, mission: this.o.endless ? '' : undefined }, dt); app.watch(raw);
    if (run) this.talk();
    if (sim.state !== 'play' && sim.endT > (this.demo ? 1 : this.talking ? 7 : 3.4) && !this.over) this.finish();
    if (this.demo && this.time > 70 && !this.over) this.finish();
  }
  instruments(dt) { void dt; const p = this.sim.players[this.me]; if (p.hp > 0 && p.hp < p.max * 0.25 && !this.demo && !this.paused) this.app.sound.play('warn', { vol: 0.6 }); const F = this.app.engine.final.uniforms; if (!settings.flashes) F.flash.value = Math.min(F.flash.value, 0.05); }
  motor(sound) { const p = this.sim.players[this.me], q = PLANES[p.type]; if (this.paused || p.hp <= 0 || this.sim.state === 'lost') { sound.engine(false); return; } const k = this.sim.kind; sound.engine(true, { rpm: k === 'free' ? 0.55 + 0.5 * p.speed / q.speed : 1 + (p.ay || 0) * 0.06, boost: p.boosting, speed: p.speed / q.speed, engines: q.crew > 1 && p.type !== 'ju87' ? 2 : 1, vol: this.app.stage.view === 'cockpit' || k === 'gunner' ? 1 : 0.75 }); }
  sync(dt) {
    const N = this.o.net; this.sendT -= dt; if (this.sendT > 0) return; if (N.isHost) { this.sendT = 1 / 16; N.send(pack(this.sim, this.out)); this.out = []; } else { this.sendT = 1 / 30; const q = { ...(this.paused ? {} : this.cmd[0] || {}), trick: this.trickOut }; this.trickOut = false; if (this.sim.kind === 'gunner') { const p = this.sim.players[this.me]; q.aim = [p.gy || 0, p.gp || 0]; } N.send(packInput(q)); }
  }
  pause(on) { this.paused = on; if (on) { this.app.sound.hush(); this.until = this.time; } const { input, touch, sound } = this.app; input.mode = on ? 'menu' : 'play'; input.release(); if (on) { input.unlock(); sound.engine(false); } touch.show(this.sim.kind, !on && !this.demo && this.app.useTouch()); sound.duck = on ? 0.35 : 1; sound.apply(); }
  finish() { if (this.over) return; this.over = true; if (this.o.net?.isHost) this.o.net.send(pack(this.sim, this.out)); this.o.onEnd(this.sim); }
  dispose() { this.over = true; clearTimeout(this.sayLater); const { app } = this; app.sound.engine(false); app.sound.hush(); app.input.unlock(); app.input.mode = 'menu'; app.input.kind = 'menu'; app.touch.show('', false); app.hud.clear(); app.hud.msg = null; app.stage.look = [0, 0]; app.stage.clear(); app.engine.final.uniforms.expo.value = app.stage.sky.p.expo; app.sound.duck = 1; app.sound.apply(); const F = app.engine.final.uniforms; F.hurt.value = F.warp.value = 0; }
}
