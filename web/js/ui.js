// DOM helpers, dialogs, keyboard and gamepad navigation, and the medals.
import { TAU, rng } from './util.js';
import { t } from './i18n.js';

/** el('button.btn.main', { onclick, text }, ...children) */
export function el(sel, o = {}, ...kids) {
  const [tag, ...cls] = sel.split('.'), n = document.createElement(tag || 'div'); if (cls.length) n.className = cls.join(' '); if (tag === 'button') n.type = 'button';
  for (const [k, v] of Object.entries(o || {})) { if (v == null || v === false) continue; if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'vars') for (const [a, b] of Object.entries(v)) n.style.setProperty(a, b); else if (k in n && typeof v !== 'string' && k !== 'list') n[k] = v; else n.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c != null && c !== false) n.append(c); return n;
}
export const root = () => document.getElementById('ui');
let sound = () => {}; export const uiSound = (f) => { sound = f; };
export const btn = (text, onclick, o = {}) => el('button.btn' + (o.cls ? '.' + o.cls : ''), { text, disabled: o.disabled, ...(o.auto ? { autofocus: '' } : {}), onclick: () => { sound(o.back ? 'back' : 'click'); onclick(); } });
/** A row of choices. */
export function chips(list, cur, pick, o = {}) { const box = el('div.chips', { role: 'group' }); const draw = (v) => box.replaceChildren(...list.map(([id, text, off, extra]) => el('button.chip', { 'aria-pressed': String(id === v), disabled: off, 'data-id': id, onclick: () => { sound('click'); cur = id; const f = box.contains(document.activeElement); draw(id); if (f) box.querySelector('[aria-pressed=true]')?.focus(); pick(id); } }, extra || null, text))); draw(cur); box.set = draw; void o; return box; }
export const field = (label, ...c) => el('div.field', {}, el('label.f', { text: label }), ...c);
/** Replaces the current screen. */
export function show(node, o = {}) { const r = root(); r.replaceChildren(node); r.back = o.back || null; let f = node.querySelector('[autofocus]') || (o.focus !== false && (node.querySelector(':scope > :not(.head) :is(button:not([disabled]),input)') || node.querySelector('button'))); if (f && f.parentNode?.matches?.('.chips')) f = f.parentNode.querySelector('[aria-pressed=true]') || f; if (f && !(f.matches('input') && matchMedia('(pointer: coarse)').matches)) f.focus({ preventScroll: true }); return node; }
export const head = (title, back, ...extra) => el('header.head', {}, back ? btn(t('ui.back'), back, { back: true, cls: 'small' }) : null, el('h2', { text: title }), ...extra);
/** A dialog with buttons [[text, value, main]]; resolves with the value. */
export function ask(title, text, buttons) {
  return new Promise((done) => { const old = document.activeElement, r = root(), close = (v) => { m.remove(); old?.focus?.({ preventScroll: true }); done(v); }, m = el('div.modal', { role: 'dialog', 'aria-modal': 'true' }, el('div.panel', {}, el('h3', { text: title }), text ? el('p', { text }) : null, el('div.row', {}, buttons.map(([l, v, main]) => btn(l, () => close(v), { cls: main ? 'main' : '', auto: main }))))); m.back = () => close(buttons[buttons.length - 1][1]); r.append(m); (m.querySelector('[autofocus]') || m.querySelector('button')).focus(); });
}
export function toast(text, ms = 3200) { root().querySelector('.toast')?.remove(); const n = el('div.toast', { text, role: 'status' }); root().append(n); setTimeout(() => n.remove(), ms); }

// --- moving around with arrow keys and gamepads --------------------------------------
const scope = () => { const m = root().querySelectorAll('.modal'); return m.length ? m[m.length - 1] : root(); };
export function goBack() { const m = scope(); const f = m.back; if (f) { sound('back'); f(); return true; } return false; }
export function move(dir) {
  const S = scope(), list = [...S.querySelectorAll('button:not([disabled]),input,[tabindex="0"]'), ...(S === root() ? document.querySelectorAll('#flags button') : [])].filter((n) => n.offsetParent !== null), a = document.activeElement; if (!list.length) return; if (!list.includes(a)) { list[0].focus(); return; }
  if (a.type === 'range' && (dir === 'left' || dir === 'right')) { a.value = +a.value + (dir === 'left' ? -1 : 1) * (+a.step || 1); a.dispatchEvent(new Event('input')); return; }
  const r = a.getBoundingClientRect(), v = dir === 'up' || dir === 'down', sg = dir === 'down' || dir === 'right' ? 1 : -1; let best = null, bs = 1e9;
  for (const n of list) { if (n === a) continue; const q = n.getBoundingClientRect(), d = v ? (sg > 0 ? q.top - r.bottom : r.top - q.bottom) : (sg > 0 ? q.left - r.right : r.left - q.right); if (d < -4) continue; const off = v ? Math.max(0, q.left - r.right, r.left - q.right) + Math.abs(q.left - r.left) * 0.15 : Math.max(0, q.top - r.bottom, r.top - q.bottom) * 2.5 + Math.abs(q.top + q.height / 2 - r.top - r.height / 2) * 0.4, s = Math.max(0, d) + off * 1.6; if (s < bs) { bs = s; best = n; } }
  if (best) { sound('move'); best.focus(); best.scrollIntoView?.({ block: 'nearest' }); } else S.querySelector('.scroll')?.scrollBy({ top: v ? sg * 120 : 0, behavior: 'smooth' });
}
export function navKey(e) {
  const inp = e.target?.matches?.('input[type=text]'); if (e.ctrlKey || e.metaKey || e.altKey) return false; if (e.code === 'Escape') return e.repeat || goBack(); if (inp) return false; const d = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.code]; if (d) { move(d); return true; } if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat && document.activeElement === document.body) { move('down'); return true; } return false;
}
export function press() { const a = document.activeElement; if (a && a !== document.body) a.click(); else move('down'); }

// --- medals ----------------------------------------------------------------------------------
export const MEDALS = ['first', 'ace', 'double', 'hundred', 'bombers', 'marksman', 'untouched', 'shepherd', 'sailor', 'streak', 'giant', 'aces', 'raf', 'escort', 'bomber', 'night', 'hard', 'friends', 'endless', 'kinds'];
const RIB = [['#24406e', '#e8dfc6'], ['#7a1f1f', '#d9b45a'], ['#3b2a66', '#e8e2f4'], ['#1f5a4a', '#e6d49a'], ['#8a5a1c', '#20262e'], ['#2a6a8a', '#f4f0e0'], ['#5a6b7e', '#c9dbe8'], ['#4a6a2c', '#e8dfc6'], ['#16324f', '#5fa8c8'], ['#a8401f', '#f2c36a']];
const GLYPH = {
  wings: (g) => { for (const s of [-1, 1]) { g.save(); g.scale(s, 1); for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(7, -9 + i * 6); g.quadraticCurveTo(28, -19 + i * 6, 47 - i * 7, -13 + i * 8); g.quadraticCurveTo(28, -8 + i * 7, 7, -4 + i * 6); g.fill(); } g.restore(); } g.beginPath(); g.arc(0, 0, 9, 0, TAU); g.fill(); },
  plane: (g) => { g.beginPath(); g.ellipse(0, 0, 5, 33, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(0, -7, 40, 8, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(0, 26, 15, 4.5, 0, 0, TAU); g.fill(); },
  star: (g, n = 5, r = 36) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i / n * Math.PI - Math.PI / 2, q = i % 2 ? r * 0.42 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.fill(); },
  target: (g) => { g.lineWidth = 5; for (const r of [32, 19]) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); } g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill(); for (let i = 0; i < 4; i++) { g.rotate(TAU / 4); g.fillRect(-2.5, -42, 5, 15); } },
  anchor: (g) => { g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -20); g.lineTo(0, 32); g.moveTo(-15, -8); g.lineTo(15, -8); g.moveTo(-29, 12); g.quadraticCurveTo(-22, 32, 0, 32); g.quadraticCurveTo(22, 32, 29, 12); g.stroke(); g.beginPath(); g.arc(0, -28, 7, 0, TAU); g.stroke(); },
  shield: (g) => { g.beginPath(); g.moveTo(-28, -28); g.quadraticCurveTo(0, -38, 28, -28); g.quadraticCurveTo(30, 16, 0, 38); g.quadraticCurveTo(-30, 16, -28, -28); g.fill(); g.globalCompositeOperation = 'destination-out'; g.fillRect(-3.5, -27, 7, 52); g.fillRect(-19, -11, 38, 7); g.globalCompositeOperation = 'source-over'; },
  moon: (g) => { g.beginPath(); g.arc(0, 0, 32, 0.6, 5.1); g.quadraticCurveTo(-10, -4, 26, 18); g.fill(); g.translate(18, -14); GLYPH.star(g, 5, 11); },
  hands: (g) => { for (const s of [-1, 1]) { g.save(); g.translate(s * 15, s * 6); g.rotate(s * 0.2); g.scale(0.62, 0.62); GLYPH.plane(g); g.restore(); } },
};
const ICON = { first: 'wings', ace: 'plane', double: 'hands', hundred: 'star', bombers: 'target', marksman: 'target', untouched: 'shield', shepherd: 'shield', sailor: 'anchor', streak: 'star', giant: 'star', aces: 'wings', raf: 'wings', escort: 'plane', bomber: 'shield', night: 'moon', hard: 'star', friends: 'hands', endless: 'moon', kinds: 'star' };
/** Paints a medal: silk ribbon, struck metal, emblem. */
export function medalCanvas(id) {
  const c = el('canvas', { width: 224, height: 300 }), g = c.getContext('2d'), i = MEDALS.indexOf(id), r = rng(i * 77 + 5), [a, b] = RIB[i % RIB.length], gold = ['hundred', 'aces', 'raf', 'escort', 'bomber', 'double', 'hard'].includes(id), M = gold ? ['#fff3b8', '#d9a935', '#7d5410'] : i % 3 === 0 ? ['#ffffff', '#b9bfc4', '#5c646b'] : ['#f3cfa0', '#b4733a', '#5a3012'];
  g.save(); g.beginPath(); g.moveTo(56, 8); g.lineTo(168, 8); g.lineTo(168, 96); g.lineTo(112, 134); g.lineTo(56, 96); g.closePath(); g.clip(); g.fillStyle = a; g.fillRect(56, 8, 112, 130); g.fillStyle = b; const w = r.int(5, 14), o = r.int(14, 36); if (i % 3 !== 1) g.fillRect(112 - w, 8, w * 2, 130); if (i % 3 !== 2) { g.fillRect(56 + o - 8, 8, 8, 130); g.fillRect(168 - o, 8, 8, 130); } for (let y = 8; y < 136; y += 3) { g.fillStyle = `rgba(0,0,0,${0.05 + (y % 2) * 0.05})`; g.fillRect(56, y, 112, 1); } const sh = g.createLinearGradient(56, 0, 168, 60); sh.addColorStop(0, 'rgba(255,255,255,.28)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.38)'); g.fillStyle = sh; g.fillRect(56, 8, 112, 130); g.restore();
  const metal = (R) => { const q = g.createRadialGradient(-R * 0.4, -R * 0.5, 2, 0, 0, R * 1.35); q.addColorStop(0, M[0]); q.addColorStop(0.5, M[1]); q.addColorStop(1, M[2]); return q; }; g.translate(112, 206); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12; g.shadowOffsetY = 6; g.fillStyle = metal(80); g.fillRect(-10, -94, 20, 24); g.beginPath(); const n = i % 4 === 0 ? 0 : i % 4 === 1 ? 8 : i % 4 === 2 ? 4 : 5; if (!n) g.arc(0, 0, 76, 0, TAU); else if (n === 4) for (let k = 0; k < 4; k++) { const an = k * TAU / 4; for (const [x, y] of [[-14, -22], [-32, -78], [32, -78], [14, -22]]) g.lineTo(x * Math.cos(an) - y * Math.sin(an), x * Math.sin(an) + y * Math.cos(an)); } else for (let k = 0; k < n * 2; k++) { const an = k / n * Math.PI - Math.PI / 2, R = k % 2 ? 56 : 82; g.lineTo(Math.cos(an) * R, Math.sin(an) * R); } g.closePath(); g.fill(); g.shadowColor = 'transparent'; g.strokeStyle = M[0]; g.globalAlpha = 0.7; g.lineWidth = 2.5; g.stroke(); g.globalAlpha = 1;
  g.fillStyle = M[2]; g.beginPath(); g.arc(0, 0, 53, 0, TAU); g.fill(); g.fillStyle = metal(52); g.beginPath(); g.arc(0, 1.5, 50, 0, TAU); g.fill(); const e = document.createElement('canvas'); e.width = e.height = 120; const q = e.getContext('2d'); q.translate(60, 60); q.fillStyle = q.strokeStyle = '#000'; GLYPH[ICON[id]](q); const tint = (col) => { const x = document.createElement('canvas'); x.width = x.height = 120; const y = x.getContext('2d'); y.drawImage(e, 0, 0); y.globalCompositeOperation = 'source-in'; y.fillStyle = col; y.fillRect(0, 0, 120, 120); return x; }; g.drawImage(tint(M[0]), -61, -61.5); g.drawImage(tint(M[2]), -58.500, -58); const f = g.createLinearGradient(0, -40, 0, 40); g.drawImage(tint(M[1]), -60, -60); void f; g.globalAlpha = 0.16; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-16, -24, 34, 17, -0.6, 0, TAU); g.fill(); g.globalAlpha = 1; return c;
}
