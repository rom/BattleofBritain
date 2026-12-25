// Languages. Texts live in lang/*.js as nested objects; t('a.b', {n: 1})
// looks them up and fills in {n}. To add a language, copy lang/en.js, add it
// to LANGS and draw a flag in icons/flag-XX.svg.
import en from './lang/en.js';
import sv from './lang/sv.js';
import { settings } from './settings.js';

export const LANGS = { en: { name: 'English', tag: 'en-GB', texts: en }, sv: { name: 'Svenska', tag: 'sv-SE', texts: sv } };
export let lang = 'en';

const at = (o, k) => k.split('.').reduce((v, p) => (v == null ? v : v[p]), o);
/** The text for a key (or an array of texts); English when missing. */
export function t(key, vars) {
  let s = at(LANGS[lang].texts, key) ?? at(en, key);
  if (s === undefined) return key;
  if (vars && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}
export const has = (key) => at(en, key) !== undefined;
export const num = (n) => Math.round(n).toLocaleString(LANGS[lang].tag);
export const day = (iso, o = { day: 'numeric', month: 'long', year: 'numeric' }) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(LANGS[lang].tag, { ...o, ...(iso.length === 10 ? { timeZone: 'UTC' } : {}) }); };

/** Picks the language: the launcher's, the saved one, the browser's, the server's. */
export function detect(serverLang) {
  let q = ''; try { q = new URLSearchParams(location.search).get('arcade-lang') || ''; } catch { /* no address */ }
  const list = [q, settings.lang, ...(serverLang && serverLang !== 'auto' ? [serverLang] : []), ...(navigator.languages || [navigator.language || ''])];
  // inside the launcher the browser language is the arcade's: it goes before the server's default
  if (window.parent !== window && serverLang && serverLang !== 'auto') list.splice(2, 1), list.push(serverLang);
  for (const l of list) { const c = String(l || '').slice(0, 2).toLowerCase(); if (LANGS[c]) return use(c); }
  return use('en');
}
export function use(l) { lang = LANGS[l] ? l : 'en'; document.documentElement.lang = lang; document.title = t('title'); return lang; }
