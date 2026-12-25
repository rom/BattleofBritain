// Both languages have the same texts, in the same shape, with the same variables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as en from '../web/js/lang/en.js';
import * as sv from '../web/js/lang/sv.js';
import { MISSIONS } from '../web/js/data/missions.js';
import { PLANES, DIFF_IDS } from '../web/js/data/planes.js';

const E = Object.values(en)[0], S = Object.values(sv)[0];
const flat = (o, p = '', out = new Map()) => { for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') flat(v, p + k + '.', out); else out.set(p + k, String(v)); return out; };
const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();

test('Swedish and English have the same keys and variables', () => {
  const a = flat(E), b = flat(S); assert.ok(a.size > 500);
  assert.deepEqual([...a.keys()].filter((k) => !b.has(k)), []); assert.deepEqual([...b.keys()].filter((k) => !a.has(k)), []);
  for (const [k, v] of a) { assert.equal(vars(b.get(k)), vars(v), k); assert.equal(!b.get(k).trim(), !v.trim(), k); }
});
test('missions, aircraft and difficulties have texts', () => {
  for (const k of Object.keys(MISSIONS)) assert.ok(E.missions[k], k);
  for (const k of Object.keys(PLANES)) assert.ok(E.planes[k], k);
  for (const k of DIFF_IDS) assert.ok(E.diff[k] && E.diffText[k], k);
});
test('texts used in the code exist', () => {
  const have = flat(E), dirs = ['web/js/', 'web/js/gfx/'], miss = [];
  for (const d of dirs) for (const f of readdirSync(new URL('../' + d, import.meta.url))) if (f.endsWith('.js') && f !== 'i18n.js') for (const m of readFileSync(new URL('../' + d + f, import.meta.url), 'utf8').matchAll(/\bt\('([\w.]+)'[,)]/g)) if (!have.has(m[1]) && ![...have.keys()].some((k) => k.startsWith(m[1] + '.'))) miss.push(f + ': ' + m[1]);
  assert.deepEqual(miss, []);
});
