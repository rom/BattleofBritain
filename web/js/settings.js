// Settings and progress, kept in localStorage. The arcade launcher writes the
// field "lang" of the settings before the game starts, so saved settings may
// be partial: they are always merged over the defaults.
export const KEY = 'battleofbritain.settings.v1';
export const PROGRESS = 'battleofbritain.progress.v1';

export const THEMES = ['command', 'ember', 'nightops', 'newsreel', 'coastal', 'contrast'];
export const GRAPHICS = ['auto', 'low', 'medium', 'high', 'ultra'];
export const ACTIONS = ['up', 'down', 'left', 'right', 'fire', 'special', 'boost', 'brake', 'trick', 'order', 'formation', 'view', 'back', 'pause'];

/** Two keys per action. In a game for two on one keyboard, keys bound for
 *  player two belong to player two; alone, player one may use them all. */
export const KEYS = () => ({
  p1: { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], fire: ['Space', 'KeyJ'], special: ['KeyE', 'KeyX'], boost: ['ShiftLeft', 'KeyK'], brake: ['KeyQ', 'KeyZ'], trick: ['KeyF', 'KeyC'], order: ['KeyR', ''], formation: ['KeyG', ''], view: ['KeyV', ''], back: ['KeyB', ''], pause: ['KeyP', ''] },
  p2: { up: ['ArrowUp', 'Numpad8'], down: ['ArrowDown', 'Numpad5'], left: ['ArrowLeft', 'Numpad4'], right: ['ArrowRight', 'Numpad6'], fire: ['Enter', 'Numpad0'], special: ['Period', 'NumpadDecimal'], boost: ['ShiftRight', 'NumpadAdd'], brake: ['Comma', 'NumpadSubtract'], trick: ['Slash', 'Numpad7'], order: ['', 'Numpad9'], formation: ['', 'Numpad3'], view: ['', 'NumpadMultiply'], back: ['', 'NumpadDivide'], pause: ['', ''] },
});

export const DEFAULTS = () => ({
  lang: '', theme: '', graphics: '', difficulty: '', music: 0.6, sound: 0.8, voice: 0.9, radio: true, banter: true, films: true, shake: true, flashes: true, view: 'chase', invert: false,
  mouse: false, sensitivity: 1, vibrate: true, touch: '', touchSize: 1, touchLeft: false, hud: 1, panel: 1, subtitles: true, name: '', name2: '', accent: '', keys: KEYS(), autoLevel: '',
});

const read = (k) => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked: play on without saving */ } };

function merge(d, s) {
  const out = { ...d };
  for (const k of Object.keys(d)) {
    if (!(k in s)) continue;
    if (k === 'keys') { for (const p of ['p1', 'p2']) for (const a of ACTIONS) { const v = s.keys?.[p]?.[a]; if (Array.isArray(v)) out.keys[p][a] = [0, 1].map((i) => (typeof v[i] === 'string' ? v[i] : '')); } continue; }
    if (typeof s[k] === typeof d[k]) out[k] = s[k];
  }
  return out;
}
export const settings = merge(DEFAULTS(), read(KEY));
const subs = new Set();
/** Calls f(settings) after every change. */
export const onSettings = (f) => { subs.add(f); };
export function set(patch) { Object.assign(settings, patch); write(KEY, settings); for (const f of subs) f(settings, patch); }
export function reset() { const { lang, name, name2 } = settings; set({ ...DEFAULTS(), lang, name, name2 }); }

const EMPTY = () => ({ camp: {}, medals: {}, stats: { kills: 0, bombers: 0, ground: 0, bosses: 0, flights: 0, won: 0, time: 0, saved: 0, bestCombo: 0, bestQuick: 0 }, seen: {} });
export const progress = { ...EMPTY(), ...read(PROGRESS) };
progress.stats = { ...EMPTY().stats, ...progress.stats };
export const saveProgress = () => write(PROGRESS, progress);
export function clearProgress() { for (const k of Object.keys(progress)) delete progress[k]; Object.assign(progress, EMPTY()); saveProgress(); }
/** State of one campaign: missions done, merit points and upgrades. */
export function campaign(id) { return (progress.camp[id] ||= { done: 0, merit: 0, up: {}, best: {}, run: null }); }
