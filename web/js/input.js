// Keyboard, mouse, touch and gamepads, merged into one command object per
// player: { x, y, fire, alt, boost, brake, trick, order, formation, aim }.
import { settings } from './settings.js';
import { clamp } from './util.js';

const PAD = { fire: [7, 0], special: [1], trick: [2], boost: [6, 5], brake: [4], order: [12], formation: [13], view: [3], back: [11] };
const EDGE = ['trick', 'order', 'formation', 'view'];
const dead = (v) => { const a = Math.abs(v); return a < 0.16 ? 0 : Math.sign(v) * (a - 0.16) / 0.84; };

export class Input {
  constructor(canvas) {
    this.held = new Set(); this.hit = new Set(); this.two = false; this.mode = 'menu'; this.look = [0, 0]; this.edge = [{}, {}]; this.mouse = { x: 0, y: 0, l: false, r: false, dx: 0, dy: 0, used: 0 }; this.touch = null; this.onKey = null; this.onPad = null; this.padHeld = new Map(); this.last = 'keys'; this.canvas = canvas; this.aim = [0, 0.05];
    const typing = (e) => /^(input|textarea|select)$/i.test(e.target?.tagName || '');
    addEventListener('keydown', (e) => {
      if (this.onKey?.(e)) { e.preventDefault(); return; } if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; this.last = 'keys';
      if (this.mode === 'play') { if (!/^F\d/.test(e.code)) e.preventDefault(); if (!e.repeat) { this.held.add(e.code); this.hit.add(e.code); } }
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.release()); document.addEventListener('visibilitychange', () => this.release());
    canvas.addEventListener('mousemove', (e) => { const m = this.mouse; m.x = (e.clientX / innerWidth) * 2 - 1; m.y = (e.clientY / innerHeight) * 2 - 1; m.dx += e.movementX || 0; m.dy += e.movementY || 0; if (this.mode === 'play') m.used = performance.now(); });
    canvas.addEventListener('mousedown', (e) => { if (e.button === 2) this.mouse.r = true; else this.mouse.l = true; this.mouse.used = performance.now(); if (this.mode === 'play' && this.wantLock && !document.pointerLockElement) canvas.requestPointerLock?.()?.catch?.(() => {}); });
    addEventListener('mouseup', (e) => { if (e.button === 2) this.mouse.r = false; else this.mouse.l = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  release() { this.held.clear(); this.hit.clear(); this.mouse.l = this.mouse.r = false; this.touch?.release(); }
  get wantLock() { return this.kind === 'gunner' || (settings.mouse && this.kind !== 'menu'); }
  unlock() { if (document.pointerLockElement) document.exitPointerLock?.(); }
  begin(kind, two) { this.kind = kind; this.two = two; this.mode = 'play'; this.release(); this.aim = [0, 0.05]; this.edge = [{}, {}]; this.steer = [0, 0]; }

  codes(p, a) { const K = settings.keys, own = K[p ? 'p2' : 'p1'][a]; if (p) return own; if (!this.two) return [...own, ...K.p2[a].filter((c) => c && !this.taken(c))]; const other = new Set(Object.values(K.p2).flat()); return own.filter((c) => !other.has(c)); }
  taken(c) { return Object.values(settings.keys.p1).some((l) => l.includes(c)); }
  down(p, a) { return this.codes(p, a).some((c) => c && this.held.has(c)); }
  was(p, a) { return this.codes(p, a).some((c) => c && this.hit.has(c)); }
  pads() { return [...(navigator.getGamepads?.() || [])].filter((g) => g && g.connected); }
  /** Which gamepad flies for a player: the second player gets the second pad, or the only one when there is just one. */
  padOf(p) { const l = this.pads(); if (!this.two) return p === 0 ? l[0] : null; return l.length > 1 ? l[p] : p === 1 ? l[0] : null; }

  /** The command of a player for the next simulation step(s). */
  read(p) {
    const o = { x: 0, y: 0, fire: false, alt: false, boost: false, brake: false, trick: false, order: false, formation: false }, D = (a) => this.down(p, a); const e = this.edge[p];
    o.x = (D('right') ? 1 : 0) - (D('left') ? 1 : 0); o.y = (D('up') ? 1 : 0) - (D('down') ? 1 : 0); o.fire = D('fire'); o.alt = D('special'); o.boost = D('boost'); o.brake = D('brake'); o.back = D('back'); const now = { trick: this.was(p, 'trick'), order: this.was(p, 'order'), formation: this.was(p, 'formation'), view: this.was(p, 'view') };
    const g = this.padOf(p);
    if (g) {
      const b = (a) => PAD[a].some((i) => g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.4)); const ax = dead(g.axes[0] || 0), ay = -dead(g.axes[1] || 0); if (ax || ay) { o.x = ax; o.y = ay; this.last = 'pad'; } if (g.buttons[14]?.pressed) o.x = -1; if (g.buttons[15]?.pressed) o.x = 1;
      o.fire ||= b('fire'); o.alt ||= b('special'); o.boost ||= b('boost'); o.brake ||= b('brake'); o.back ||= b('back'); if (o.fire) this.last = 'pad'; for (const a of EDGE) { const d = b(a); if (d && !e['g' + a]) now[a] = true; e['g' + a] = d; } o.lookAt = [dead(g.axes[2] || 0), -dead(g.axes[3] || 0)];
    }
    if (p === 0 && this.touch?.on) { const q = this.touch; if (q.x || q.y) { o.x = q.x; o.y = q.y; } o.fire ||= q.b.fire || q.auto; o.alt ||= q.b.special; o.boost ||= q.b.boost; o.brake ||= q.b.brake; for (const a of EDGE) if (q.tap[a]) { now[a] = true; q.tap[a] = false; } if (q.tilt) { o.x = q.tilt[0]; o.y = q.tilt[1]; } }
    const free = this.kind === 'free' || this.kind === 'gunner'; if (settings.invert && free) o.y = -o.y;
    if (p === 0) this.useMouse(o, free);
    for (const a of EDGE) o[a] = !!now[a]; const s = settings.sensitivity; if (free && s !== 1) { o.x = Math.sign(o.x) * Math.pow(Math.abs(o.x), 1 / s) * Math.min(1, 0.5 + s / 2); o.y = Math.sign(o.y) * Math.pow(Math.abs(o.y), 1 / s) * Math.min(1, 0.5 + s / 2); }
    return o;
  }
  useMouse(o, free) {
    const m = this.mouse, lock = !!document.pointerLockElement, sg = settings.invert && free ? 1 : -1, k = settings.sensitivity;
    if (this.kind === 'gunner' && !this.touch?.on) {
      if (o.x || o.y) { this.kb = true; } else if (m.used && (m.dx || m.dy) && (lock || m.l)) this.kb = false;
      if (lock || (m.used && !this.kb)) { this.aim[0] = clamp(this.aim[0] + m.dx * 0.0022 * k, -1.35, 1.35); this.aim[1] = clamp(this.aim[1] + m.dy * 0.0022 * k * sg, -0.35, 1.05); if (!this.kb && m.used) o.aim = [...this.aim]; } o.fire ||= m.l; o.boost ||= m.r;
    } else if (settings.mouse) {
      if (lock) { this.steer[0] = clamp(this.steer[0] + m.dx * 0.004 * k, -1, 1); this.steer[1] = clamp(this.steer[1] + m.dy * 0.004 * k * sg, -1, 1); this.steer[0] *= 0.985; this.steer[1] *= 0.985; if (!o.x) o.x = this.steer[0]; if (!o.y) o.y = this.steer[1]; } o.fire ||= m.l; o.alt ||= m.r;
    }
    m.dx = m.dy = 0;
  }
  /** Keeps mouse aiming in step after the turret was moved with the keys. */
  syncAim(yaw, pitch) { if (this.kb || !this.mouse.used) this.aim = [yaw || 0, pitch || 0]; }
  flush() { this.hit.clear(); }
  /** Pause asked for? (key, Start button) */
  paused() { if (this.was(0, 'pause') || this.hit.has('Escape')) return true; let r = false; for (const g of this.pads()) { const d = g.buttons[9]?.pressed; if (d && !this.padHeld.get('p' + g.index)) r = true; this.padHeld.set('p' + g.index, d); } return r; }

  /** Menu commands from gamepads: up, down, left, right, ok, back. */
  menuPad() {
    const out = []; for (const g of this.pads()) {
      const s = { up: g.buttons[12]?.pressed || g.axes[1] < -0.55, down: g.buttons[13]?.pressed || g.axes[1] > 0.55, left: g.buttons[14]?.pressed || g.axes[0] < -0.55, right: g.buttons[15]?.pressed || g.axes[0] > 0.55, ok: g.buttons[0]?.pressed || g.buttons[9]?.pressed, back: g.buttons[1]?.pressed };
      for (const [k, d] of Object.entries(s)) { const id = g.index + k, h = this.padHeld.get(id), now = performance.now(); if (d && (!h || (now - h > 420 && !['ok', 'back'].includes(k)))) { out.push(k); this.padHeld.set(id, h ? now - 300 : now); this.last = 'pad'; } else if (!d && h) this.padHeld.set(id, 0); } this.padHeld.set('p' + g.index, g.buttons[9]?.pressed);
    } return out;
  }
  rumble(k, ms = 120) { if (!settings.vibrate) return; if (this.last === 'pad') for (const g of this.pads()) g.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, k), weakMagnitude: Math.min(1, k * 0.7) })?.catch?.(() => {}); else if (this.touch?.on) navigator.vibrate?.(Math.round(ms * 0.35 * Math.min(1, k + 0.3))); }
}

const KEYNAMES = { Space: 'Space', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', Period: '.', Comma: ',', Slash: '/', Enter: 'Enter', Escape: 'Esc', Backquote: '`', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '<', NumpadDecimal: 'Num .', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num ×', NumpadDivide: 'Num ÷' };
let layout = null; try { navigator.keyboard?.getLayoutMap?.().then((m) => { layout = m; }).catch(() => {}); } catch { /* not in frames */ }
/** Readable name of a key code (following the keyboard layout when known). */
export const keyName = (c) => (!c ? '–' : KEYNAMES[c] && !(layout?.get(c)) ? KEYNAMES[c] : layout?.get(c)?.toUpperCase() || KEYNAMES[c] || c.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num '));

/** The on-screen stick and buttons. */
export class Touch {
  constructor(root, labels) {
    this.root = root; this.on = false; this.b = {}; this.tap = {}; this.x = this.y = 0; this.auto = false; this.labels = labels; this.sid = null;
    const mk = (c, p = root) => { const d = document.createElement('div'); d.className = c; p.append(d); return d; }; this.pad = mk('t-pad'); this.base = mk('t-base', this.pad); this.knob = mk('t-knob', this.base); this.btns = mk('t-btns'); this.el = {};
    for (const a of ['fire', 'special', 'boost', 'trick', 'brake', 'order', 'view']) { const d = mk('t-btn t-' + a, this.btns); d.dataset.a = a; this.el[a] = d; const off = (e) => { e.preventDefault(); this.b[a] = false; d.classList.remove('on'); }; d.addEventListener('pointerdown', (e) => { e.preventDefault(); d.setPointerCapture?.(e.pointerId); this.b[a] = true; this.tap[a] = true; d.classList.add('on'); }); d.addEventListener('pointerup', off); d.addEventListener('pointercancel', off); d.addEventListener('lostpointercapture', off); }
    const mv = (e) => { if (e.pointerId !== this.sid) return; e.preventDefault(); const R = this.R; let dx = e.clientX - this.c[0], dy = e.clientY - this.c[1]; const l = Math.hypot(dx, dy); if (l > R) { this.c[0] += dx * (1 - R / l) * 0.5; this.c[1] += dy * (1 - R / l) * 0.5; dx *= R / l; dy *= R / l; } this.knob.style.transform = `translate(${dx}px,${dy}px)`; const v = (q) => { const a = Math.abs(q / R); return a < 0.1 ? 0 : Math.sign(q) * Math.min(1, (a - 0.1) / 0.8); }; this.x = v(dx); this.y = -v(dy); };
    this.pad.addEventListener('pointerdown', (e) => { if (this.sid !== null) return; e.preventDefault(); this.sid = e.pointerId; this.pad.setPointerCapture?.(e.pointerId); const r = this.pad.getBoundingClientRect(); this.R = Math.min(70, Math.max(38, Math.min(innerWidth, innerHeight) * 0.13)) * settings.touchSize; this.c = [e.clientX, e.clientY]; this.base.style.left = e.clientX - r.left + 'px'; this.base.style.top = e.clientY - r.top + 'px'; this.base.classList.add('on'); mv(e); });
    this.pad.addEventListener('pointermove', mv); const up = (e) => { if (e.pointerId === this.sid) this.release(true); }; this.pad.addEventListener('pointerup', up); this.pad.addEventListener('pointercancel', up);
  }
  release(stick) { this.sid = null; this.x = this.y = 0; this.knob.style.transform = ''; this.base.classList.remove('on'); this.base.style.left = this.base.style.top = ''; if (!stick) { this.b = {}; this.tap = {}; for (const d of Object.values(this.el)) d.classList.remove('on'); } }
  show(kind, on) { this.on = on; this.root.hidden = !on; if (!on) { this.release(); return; } this.root.dataset.kind = kind; this.root.classList.toggle('lefty', settings.touchLeft); this.root.style.setProperty('--ts', settings.touchSize); for (const [a, d] of Object.entries(this.el)) d.textContent = this.labels(a, kind); this.auto = kind === 'scroll' || kind === 'iso'; }
}
