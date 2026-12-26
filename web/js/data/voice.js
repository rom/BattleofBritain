// Who says what on the radio and in the cockpit. The words are in the language
// files (radio.*), in the same order; an inner list is an exchange. The recordings
// are web/assets/voice/<speaker>/<kind>-<line>[-<part>].mp3, made by tools/voices.
// lead: the mission's speaker, mate: the wingman, crew: the man at the back,
// you: the pilot.
export const ROLES = {
  raf: {
    start: ['lead', 'lead', 'lead', 'lead'],
    wave: ['lead', 'lead', 'lead', 'lead', 'lead'],
    down: ['mate', 'mate', 'mate', 'mate', 'mate', 'mate'],
    hurt: ['mate', 'mate', 'mate', 'you'],
    lost: ['lead', 'lead'],
    ally: ['mate', 'mate', 'lead'],
    boss: ['lead', 'lead'],
    bossdown: ['lead', 'lead'],
    special: ['you', 'you'],
    cover: [['you', 'mate'], ['you', 'mate']],
    attack: [['you', 'mate'], ['you', 'mate']],
    form: [['you', 'mate'], ['you', 'mate']],
    finger: ['you'],
    vic: ['you'],
    astern: ['you'],
    abreast: ['you'],
    stuka: ['mate'],
    flak: ['you', 'mate'],
    heat: ['you', 'you'],
    bombs: ['you'],
    hit: ['you', 'mate'],
    solo: ['you', 'you', 'you', 'you', 'you', 'you'],
    chat: [['mate', 'you', 'mate'], ['you', 'mate'], ['mate', 'you', 'mate'], ['you', 'mate'], ['mate', 'you'], ['lead', 'you']],
    home: ['lead', 'lead'],
    fail: ['lead'],
  },
  lw: {
    start: ['lead', 'lead', 'lead'],
    wave: ['lead', 'lead', 'lead', 'lead'],
    gwave: ['crew', 'crew', 'crew'],
    down: ['mate', 'mate', 'mate', 'mate', 'mate'],
    hurt: ['mate', 'mate', 'you'],
    lost: ['lead', 'lead'],
    ally: ['mate', 'mate'],
    boss: ['lead', 'lead'],
    bossdown: ['lead', 'lead'],
    special: ['you', 'you'],
    cover: [['you', 'mate'], ['you', 'mate']],
    attack: [['you', 'mate'], ['you', 'mate']],
    form: [['you', 'mate'], ['you', 'mate']],
    finger: ['you'],
    vic: ['you'],
    astern: ['you'],
    abreast: ['you'],
    flak: ['you', 'mate'],
    heat: ['you', 'you'],
    bombs: ['crew', 'crew'],
    hit: ['crew', 'crew'],
    solo: ['you', 'you', 'you', 'you', 'you'],
    chat: [['you', 'mate'], ['mate', 'you'], ['mate', 'you'], ['you', 'mate'], ['lead', 'you']],
    crew: [['crew', 'you'], ['crew', 'you', 'crew'], ['crew', 'you'], ['crew', 'you'], ['crew', 'you'], ['crew', 'you']],
    home: ['lead', 'lead'],
    fail: ['lead'],
  },
};
/** Said inside the aircraft (muttering, intercom) and not over the radio. */
export const CABIN = new Set(['solo', 'heat', 'crew', 'gwave', 'bombs', 'hit']);
export const LEADS = { raf: ['hale', 'cartwright'], lw: ['voss', 'lindner', 'brenner'] };
/** The person behind a role. lead: the mission's speaker, crewed: more than one on board. */
export function person(side, role, lead, crewed) {
  if (role === 'lead') return lead; if (role === 'you') return side === 'raf' ? 'you-raf' : 'you-lw'; if (role === 'crew') return 'lindner';
  return side === 'raf' ? 'nowak' : lead === 'brenner' || (lead !== 'lindner' && !crewed) ? 'lindner' : 'brenner';
}
export const clip = (who, kind, i, j) => `${who}/${kind}-${i}${j === undefined ? '' : '-' + j}`;
/** Every recording needed for the radio: { who, kind, i, j, side }. */
export function clips() {
  const out = new Map(); for (const side of ['raf', 'lw']) for (const [kind, L] of Object.entries(ROLES[side])) L.forEach((x, i) => (Array.isArray(x) ? x : [x]).forEach((role, n) => { const j = Array.isArray(x) ? n : undefined; const who = role === 'lead' ? LEADS[side] : role === 'mate' && side === 'lw' ? ['lindner', 'brenner'] : [person(side, role)]; for (const w of who) out.set(clip(w, kind, i, j), { who: w, kind, i, j, side }); }));
  return out;
}
