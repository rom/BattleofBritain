// Battle of Britain: Skies of 1940. Starts everything, runs the frame loop
// and moves between menus, films and flights.
import { Engine } from './gfx/engine.js';
import { Stage } from './gfx/stage.js';
import { Cinema, Room as Briefing } from './gfx/cinema.js';
import { Input, Touch } from './input.js';
import { Sound } from './audio/sfx.js';
import { Music } from './audio/music.js';
import { Hud } from './hud.js';
import { Play } from './play.js';
import { Menus } from './menus.js';
import { LANGS, detect, lang, t, use } from './i18n.js';
import { GRAPHICS, THEMES, onSettings, set, settings } from './settings.js';
import { getConfig } from './api.js';
import { el, goBack, move, navKey, press, root, uiSound } from './ui.js';

const $ = (id) => document.getElementById(id), LEVELS = ['low', 'medium', 'high', 'ultra'];

class App {
  async boot() {
    const bar = (p) => $('bar').style.setProperty('--p', p + '%'); bar(12); this.framed = window.parent !== window; this.cfg = await getConfig(); detect(this.cfg.language); this.sound = new Sound(); this.music = new Music(this.sound); if (!this.cfg.music && !localStorage.getItem('battleofbritain.settings.v1')) set({ music: 0 }); if (!this.cfg.sound && settings.sound === 0.8) settings.sound = 0;
    uiSound((n) => this.sound.play(n)); this.look(); this.flags(); bar(30); await Promise.race([Promise.all(['700 20px Oswald', '500 20px Oswald', '600 20px "Barlow Condensed"', '400 20px "Barlow Condensed"', '400 20px "Special Elite"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 4000))]).catch(() => {}); bar(48);
    this.hud = new Hud($('hud')); this.hud.lips = () => this.sound.voice.level(); this.input = new Input($('view')); this.touch = new Touch($('touch'), (a, k) => t('touch.' + (a === 'special' && (k === 'bomb' || this.play?.sim.players[0].maxBombs) ? 'bomb' : a)));
    try { this.engine = new Engine($('view')); } catch (e) { console.error(e); $('veil').classList.add('gone'); root().append(el('div.modal', {}, el('div.panel', {}, el('h3', { text: t('title') }), el('p', { text: t('ui.nowebgl') })))); return; }
    this.quality(); bar(62); await new Promise((r) => setTimeout(r)); this.stage = new Stage(this.engine); this.cinema = new Cinema(this.stage); bar(88); this.menus = new Menus(this); this.idle = 0; this.last = performance.now();
    this.listen(); this.menus.title(); this.tick(this.last); bar(100); setTimeout(() => $('veil').classList.add('gone'), 60); this.ready = true;
  }
  /** Theme, accent colour and language of the page. */
  look() {
    const d = document.documentElement, th = THEMES.includes(settings.theme) ? settings.theme : THEMES.includes(this.cfg.theme) ? this.cfg.theme : 'command'; d.dataset.theme = th; this.theme = th; const a = /^#[0-9a-f]{6}$/i.test(settings.accent) ? settings.accent : '';
    if (a) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)); d.style.setProperty('--accent', a); d.style.setProperty('--accent-ink', r * 0.3 + g * 0.59 + b * 0.11 > 120 ? '#14120c' : '#ffffff'); } else { d.style.removeProperty('--accent'); d.style.removeProperty('--accent-ink'); } this.hud?.colors();
  }
  get mobile() { return matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; }
  useTouch() { const v = settings.touch || this.cfg.touchControls; return v === 'on' || (v !== 'off' && this.mobile); }
  quality() { const g = GRAPHICS.includes(settings.graphics) ? settings.graphics : GRAPHICS.includes(this.cfg.graphics) ? this.cfg.graphics : 'auto'; this.auto = g === 'auto'; const q = this.auto ? (LEVELS.includes(settings.autoLevel) ? settings.autoLevel : this.mobile ? 'medium' : 'high') : g; if (q !== this.engine.qname) { this.engine.setQuality(q); this.dirty = true; } }
  /** Keeps the frame rate up: first the resolution, then the level of detail. */
  watch(ms) { if (ms > 400 || document.hidden) return; const E = this.engine; E.adapt(ms); if (!this.auto) return; this.bad = E.scale <= 0.62 && E.avg > 26 ? (this.bad || 0) + ms : 0; if (this.bad > 5000) { this.bad = 0; const i = LEVELS.indexOf(E.qname); if (i > 0) { set({ autoLevel: LEVELS[i - 1] }); E.avg = 0; } } }
  flags() { $('flags').replaceChildren(...Object.entries(LANGS).map(([id, l]) => el('button', { 'aria-pressed': String(id === lang), 'aria-label': l.name, title: l.name, lang: id, onclick: () => { this.sound.play('click'); this.setLang(id); } }, el('img', { src: `icons/flag-${id}.svg`, alt: '' })))); }
  setLang(id) { use(id); set({ lang: id }); this.flags(); if (this.play && !this.play.paused && !this.play.demo) return; if (this.play?.demo) this.stopDemo(); else this.menus.redraw(); }

  listen() {
    const wake = () => { this.idle = 0; if (this.sound.start()) this.music.resume(); }; for (const n of ['pointerdown', 'keydown', 'touchend']) addEventListener(n, wake, { capture: true }); addEventListener('pointermove', () => { this.idle = 0; });
    addEventListener('keydown', (e) => { if (this.play?.demo) { e.preventDefault(); this.stopDemo(); return; } if (this.input.onKey || this.input.mode === 'play' || e.defaultPrevented) return; if (this.skip && ['Enter', 'Space', 'Escape'].includes(e.code)) { e.preventDefault(); this.skip(); return; } if (navKey(e)) e.preventDefault(); }); addEventListener('pointerdown', (e) => { if (this.play?.demo && !e.target.closest?.('#flags')) this.stopDemo(); });
    addEventListener('resize', () => { this.dirty = true; }); onSettings((s, p) => { this.sound.apply(); if (p.voice > 0 || p.radio) { clearTimeout(this.trial); this.trial = setTimeout(() => this.sound.voice.say('hale/start-0', 'radio'), 250); } if ('theme' in p || 'accent' in p) this.look(); if ('graphics' in p || 'autoLevel' in p) this.quality(); }); const away = () => { if (this.play && !this.play.demo && !this.play.o.net && !this.play.paused && this.play.sim.state === 'play') this.menus.pause(); }; addEventListener('blur', () => { setTimeout(() => { if (!document.hasFocus() || document.hidden) away(); }, 150); }); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
  }
  tick(now) {
    requestAnimationFrame((n) => this.tick(n)); const raw = now - this.last; this.last = now; if (raw <= 0) return; const dt = Math.min(raw / 1000, 0.1); this.engine.resize();
    if (!this.play || this.play.paused || this.play.demo) for (const c of this.input.menuPad()) { this.idle = 0; if (this.play?.demo) { this.stopDemo(); break; } if (this.skip) { if (c === 'ok' || c === 'back') this.skip(); continue; } if (c === 'ok') press(); else if (c === 'back') goBack(); else move(c); }
    try { if (this.play) this.play.frame(dt, raw); else if (!this.still || this.dirty) { this.layer?.(dt); this.dirty = false; if (raw < 400) this.watch(raw); } } catch (e) { if (!this.failed) { this.failed = true; console.error(e); } }
    if (this.menus.isTitle && !this.play) { this.idle += dt; if (this.cfg.demoDelay > 0 && this.idle > this.cfg.demoDelay) this.attract(); } this.menus.frame(dt);
  }

  // --- what is behind the menus -------------------------------------------------------
  backTitle(side = this.side || 'raf', sky) { this.still = false; if (this.cinema.kind !== 'title' || this.titleSide !== side) { this.titleSide = side; this.cinema.title(side, sky || (side === 'raf' ? 'morning' : 'afternoon')); } this.layer = (dt) => this.cinema.frame(dt); }
  backPlane(type) { this.still = false; this.cinema.show(type); this.layer = (dt) => this.cinema.frame(dt); }
  async backRoom(name) { this.briefing ||= new Briefing(this.engine); this.still = false; const r = this.briefing; await r.show(name); this.layer = (dt) => { const tall = innerWidth < innerHeight; r.frame(dt, { x: tall ? 0 : -0.46, zoom: tall ? 0.92 : 1 }); }; }
  /** Plays a film; resolves when it is over or skipped. make: async (cinema) => … */
  async film(make, caption = '') {
    if (!settings.films) return; const n = el('div.film', { onclick: () => this.skip?.() }, caption ? el('p', { text: caption }) : null, el('button.btn.small', { text: t('ui.skip') })), F = this.engine.final.uniforms; this.menus.blank(n); this.layer = null; F.fade.value = 1; await make(this.cinema); F.fade.value = 0;
    await new Promise((done) => { const end = () => { this.skip = null; this.layer = null; done(); }; this.skip = end; this.layer = (dt) => { this.cinema.frame(dt, (c) => this.sound.play(c)); if (this.cinema.t >= this.cinema.dur) end(); }; }); this.cinema.clear(); F.fade.value = 0; F.sepia.value = 0;
  }

  // --- flights -----------------------------------------------------------------------------
  fly(o) { this.end(); this.still = false; this.menus.blank(o.demo ? el('div.demo', { text: t('ui.demoLabel') }) : this.useTouch() ? el('button.pausebtn', { 'aria-label': t('pause.title'), onclick: () => this.menus.pause() }) : null); $('flags').hidden = !o.demo; document.body.style.cursor = o.demo ? '' : 'none'; if (document.activeElement !== document.body) document.activeElement?.blur?.(); this.play = new Play(this, { onPause: () => this.menus.pause(), ...o }); return this.play; }
  end() { if (!this.play) return; this.play.dispose(); this.play = null; $('flags').hidden = false; document.body.style.cursor = ''; this.failed = false; }
  attract() { this.idle = 0; this.round = (this.round || 0) + 1; if (this.round % 3 === 0) { this.menus.scores({ attract: true }); return; } this.demo(); }
  demo() { const l = ['r1', 'b9', 'r2', 'e4', 'r8', 'b2', 'r7', 'e2']; this.dn = ((this.dn ?? -1) + 1) % l.length; this.menus.demo(l[this.dn]); }
  stopDemo() { this.idle = 0; this.end(); this.menus.title(); }
  exit() { window.parent.postMessage({ source: 'arcade-bridge', type: 'exit' }, '*'); }
}
const app = globalThis.bob = new App();
app.boot().catch((e) => { console.error(e); $('veil').classList.add('gone'); });
