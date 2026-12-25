// The cast. Every character is a parameter set for the sculptor in head.mjs
// and body.mjs. Colours are sRGB hex.
export const PEOPLE = {
  ashford: { side: 'raf', head: 'helmet', goggles: 'up', skin: 0xe2ac8c, hair: 0x7a5230, eye: 0x4f7fae, jaw: 1, age: 0.1, brow: 1, nose: 1, torso: 'irvin', scarf: 0xb9c2cc, seed: 3 },
  nowak: { side: 'raf', head: 'helmet', goggles: 'up', skin: 0xd59a78, hair: 0x2f2119, eye: 0x5c6f4a, jaw: 1.12, age: 0.55, brow: 1.35, nose: 1.18, moustache: 'trim', stubble: 0.5, torso: 'irvin', scarf: 0x8d1f24, seed: 11 },
  hale: { side: 'raf', head: 'waaf', female: true, skin: 0xefbfa4, hair: 0x5b2f1c, eye: 0x4c7a5a, jaw: 0.82, age: 0, brow: 0.55, nose: 0.82, lips: 0xb1383f, torso: 'tunic', cloth: 0x5a6b7e, seed: 5 },
  cartwright: { side: 'raf', head: 'cap', skin: 0xdc9f82, hair: 0x9a6a3a, eye: 0x5d87a6, jaw: 1.06, age: 0.75, brow: 1.2, nose: 1.1, moustache: 'handlebar', torso: 'tunic', cloth: 0x5a6b7e, ribbons: true, seed: 8 },
  kestrel: { side: 'raf', head: 'helmet', goggles: 'up', skin: 0xcf9474, hair: 0x9c3b1c, eye: 0x6b8f8a, jaw: 1.15, age: 0.4, brow: 1.4, nose: 1.05, moustache: 'trim', torso: 'irvin', scarf: 0xb3261e, scar: true, seed: 21 },
  brenner: { side: 'lw', head: 'helmet', goggles: 'up', skin: 0xdba584, hair: 0xb58a4c, eye: 0x6a93b5, jaw: 1.05, age: 0.25, brow: 1.1, nose: 1.02, torso: 'lwjacket', scarf: 0xd8d2c0, seed: 14 },
  lindner: { side: 'lw', head: 'helmet', goggles: 'none', skin: 0xd79b79, hair: 0x4a3524, eye: 0x6f5a3a, jaw: 1.18, age: 0.6, brow: 1.25, nose: 1.22, stubble: 0.8, torso: 'lwsuit', scarf: 0x5d6a4c, seed: 17 },
  voss: { side: 'lw', head: 'cap', skin: 0xd8a283, hair: 0x55504b, eye: 0x7b8fa0, jaw: 1, age: 0.85, brow: 1.1, nose: 1.12, torso: 'tunic', cloth: 0x6f7f8c, ribbons: true, seed: 23 },
  falkenried: { side: 'lw', head: 'cap', skin: 0xd39c7c, hair: 0x1e1a18, eye: 0x9ab4c4, jaw: 1.1, age: 0.45, brow: 1.45, nose: 1.08, torso: 'lwjacket', scarf: 0xe9c84a, scar: true, seed: 29 },
};
/** Full figures for the film sequences: body + the head of a cast member. */
export const FIGURES = {
  rafpilot: { side: 'raf', kind: 'pilot' },
  lwpilot: { side: 'lw', kind: 'pilot' },
  erk: { side: 'raf', kind: 'crew', cloth: 0x4f5d6e },
  mechanic: { side: 'lw', kind: 'crew', cloth: 0x37352f },
};
