// Every line that is spoken in the game has a speaker, texts in both languages
// and a recording of exactly those words.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import en from '../web/js/lang/en.js';
import sv from '../web/js/lang/sv.js';
import { MISSIONS } from '../web/js/data/missions.js';
import { PLANES } from '../web/js/data/planes.js';
import { ROLES, clip, person } from '../web/js/data/voice.js';
import { script } from '../tools/voices/script.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'), de = JSON.parse(read('tools/voices/german.json')), DIR = new URL('../web/assets/voice/', import.meta.url);
const shape = (o) => Object.fromEntries(Object.entries(o).map(([k, L]) => [k, L.map((x) => (Array.isArray(x) ? x.length : 0))]));

test('speakers, subtitles and German words have the same shape', () => {
  for (const s of ['raf', 'lw']) for (const L of [en, sv]) assert.deepEqual(shape(L.radio[s]), shape(ROLES[s]), s);
  assert.deepEqual(shape(de.radio), shape(ROLES.lw));
});
test('every line is recorded, with the words of today, and nothing is left over', () => {
  const S = script(), have = JSON.parse(read('tools/voices/recorded.json')), files = readdirSync(DIR, { recursive: true }).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4).replaceAll('\\', '/')).sort();
  assert.deepEqual(files, S.map((x) => x.file).sort()); for (const x of S) { assert.equal(have[x.file], x.text, x.file); assert.ok(statSync(new URL(x.file + '.mp3', DIR)).size > 2000, x.file); }
});
test('whoever flies and whoever leads, the recordings exist', () => {
  const need = new Set(); for (const [id, m] of Object.entries(MISSIONS)) { for (const n of [1, 3]) need.add(clip(m.speaker, 'm-' + id, n)); for (const y of ['down', 'protect', 'targets']) need.add(`${m.speaker}/why-${y}`); }
  for (const [side, lead] of [...Object.values(MISSIONS).map((m) => [m.side, m.speaker]), ['raf', 'hale'], ['lw', 'voss']]) for (const crewed of [false, true]) for (const [kind, L] of Object.entries(ROLES[side])) L.forEach((x, i) => (Array.isArray(x) ? x : [x]).forEach((r, j) => need.add(clip(person(side, r, lead, crewed), kind, i, Array.isArray(x) ? j : undefined))));
  assert.deepEqual([...need].filter((f) => !existsSync(new URL(f + '.mp3', DIR))), []);
});
test('calls made by the game exist on the side that makes them', () => {
  for (const k of ['cover', 'attack', 'form', 'finger', 'vic', 'astern', 'abreast', 'start', 'wave', 'home', 'fail', 'heat', 'bombs', 'hit', 'flak', 'solo', 'chat', 'special', 'boss', 'bossdown', 'lost', 'ally', 'hurt', 'down']) for (const s of ['raf', 'lw']) assert.ok(ROLES[s][k], s + k); assert.ok(ROLES.lw.crew && ROLES.lw.gwave && ROLES.raf.stuka); assert.ok(Object.values(PLANES).some((p) => p.crew > 1));
});
