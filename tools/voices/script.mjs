// Prints everything that is to be spoken, as JSON for make.py:
// [{ file, who, lang, text, mood }]. mood: calm, radio or urgent.
import { readFileSync } from 'node:fs';
import * as enModule from '../../web/js/lang/en.js';
import { MISSIONS } from '../../web/js/data/missions.js';
import { LEADS, clip, clips } from '../../web/js/data/voice.js';

const en = enModule.default, de = JSON.parse(readFileSync(new URL('./german.json', import.meta.url), 'utf8'));
const URGENT = new Set(['wave', 'gwave', 'hurt', 'ally', 'boss', 'special', 'attack', 'stuka', 'flak', 'bombs', 'hit', 'down']);

export function script() {
  const out = [];
  for (const [file, c] of clips()) { const L = (c.side === 'raf' ? en.radio.raf : de.radio)[c.kind][c.i]; out.push({ file, who: c.who, lang: c.side === 'raf' ? 'en' : 'de', text: c.j === undefined ? L : L[c.j], mood: URGENT.has(c.kind) ? 'urgent' : 'radio' }); }
  for (const [id, m] of Object.entries(MISSIONS)) { const raf = m.side === 'raf', T = raf ? [en.missions[id][1], en.missions[id][3]] : de.missions[id]; T.forEach((text, k) => out.push({ file: clip(m.speaker, 'm-' + id, k ? 3 : 1), who: m.speaker, lang: raf ? 'en' : 'de', text, mood: 'calm' })); }
  for (const side of ['raf', 'lw']) for (const who of LEADS[side]) {
    const raf = side === 'raf', lang = raf ? 'en' : 'de', W = raf ? en.result.why : de.why; for (const k of Object.keys(W)) out.push({ file: `${who}/why-${k}`, who, lang, text: W[k], mood: 'calm' });
    if (who === 'hale' || who === 'voss') out.push({ file: clip(who, 'm-quick', 3), who, lang, text: raf ? en.missions.quick[3] : de.missions.quick[1], mood: 'calm' });
  }
  return out;
}
if (process.argv[1]?.endsWith('script.mjs')) process.stdout.write(JSON.stringify(script(), null, 1) + '\n');
