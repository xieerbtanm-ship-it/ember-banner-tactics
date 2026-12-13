// Static game data: board geometry, terrain rules, unit classes and the
// three campaign maps. Nothing here mutates; state.js turns it into a battle.

export const COLS = 12;
export const ROWS = 9;
export const TILE = 64;
export const BOARD_X = 24;
export const BOARD_Y = 118;
export const VIEW_W = 1280;
export const VIEW_H = 800;

// Terrain keyed by the character used in the map rows below.
// cost: movement points to enter (Infinity = impassable)
// cover: hit-chance penalty for anyone shooting at a unit standing here
export const TERRAIN = {
  '.': { name: 'Embergrass', cost: 1, cover: 0, blurb: 'Open ground. No cover.' },
  F: { name: 'Pinewood', cost: 2, cover: 25, blurb: 'Forest: 2 move to enter, -25% to be hit.' },
  H: { name: 'High ground', cost: 2, cover: 0, blurb: 'Hill: 2 move, +15% hit and +1 ranged damage from here.' },
  '~': { name: 'River', cost: Infinity, cover: 0, blurb: 'Deep water. Impassable — use the bridge.' },
  '=': { name: 'Stone bridge', cost: 1, cover: 0, blurb: 'A narrow crossing. Hold it or rush it.' },
  R: { name: 'Old ruins', cost: 1, cover: 20, blurb: 'Ruins: -20% to be hit.' },
  '#': { name: 'Keep wall', cost: Infinity, cover: 0, blurb: 'Wall. Blocks movement and line of sight.' },
  V: { name: 'Ember vent', cost: 1, cover: 0, blurb: 'Vent: 3 damage to whoever ends their turn on it.' },
};

// Unit classes. range is [min, max] in Manhattan tiles; armor subtracts
// from every hit taken. ability is the Q-key special, on a cooldown.
export const CLASSES = {
  warden: {
    label: 'Warden', glyph: 'W', hp: 26, move: 4, range: [1, 1], dmg: 8, armor: 2, speed: 4,
    ability: 'Shield Wall', cooldown: 3,
    blurb: 'Armoured sword-and-shield. Shield Wall (Q): adjacent allies take -3 damage for a round.',
  },
  lancer: {
    label: 'Lancer', glyph: 'L', hp: 21, move: 6, range: [1, 2], dmg: 6, armor: 0, speed: 8,
    ability: 'Charge', cooldown: 0,
    blurb: 'Fast spear, reach 2. Charge: +3 damage after moving 3+ tiles.',
  },
  archer: {
    label: 'Ember Archer', glyph: 'A', hp: 17, move: 4, range: [2, 3], dmg: 7, armor: 0, speed: 7,
    ability: 'Aimed Shot', cooldown: 3,
    blurb: 'Bow, range 2-3 (not point blank). Aimed Shot (Q): +20% hit, +3 damage.',
  },
  adept: {
    label: 'Pyre Adept', glyph: 'P', hp: 16, move: 4, range: [1, 2], dmg: 8, armor: 0, speed: 5,
    ability: 'Ember Nova', cooldown: 3,
    blurb: 'Fire magic, range 1-2, ignores cover. Ember Nova (Q): blast a cross of tiles.',
  },
  medic: {
    label: 'Banner Medic', glyph: 'M', hp: 18, move: 5, range: [1, 2], dmg: 3, armor: 0, speed: 6,
    ability: 'Mend', cooldown: 0,
    blurb: 'Click a wounded ally in range 2 to heal 9. Allies beside the banner get +10% hit.',
  },
  raider: {
    label: 'Raider', glyph: 'R', hp: 18, move: 5, range: [1, 1], dmg: 7, armor: 0, speed: 6,
    ability: '—', cooldown: 0, blurb: 'Fast axe fighter.',
  },
  slinger: {
    label: 'Slinger', glyph: 'S', hp: 14, move: 4, range: [2, 3], dmg: 6, armor: 0, speed: 7,
    ability: '—', cooldown: 0, blurb: 'Stones from range 2-3. Fragile up close.',
  },
  brute: {
    label: 'Brute', glyph: 'B', hp: 32, move: 3, range: [1, 1], dmg: 10, armor: 2, speed: 2,
    ability: '—', cooldown: 0, blurb: 'Slow, armoured, hits like a falling gate.',
  },
  hexer: {
    label: 'Hexer', glyph: 'X', hp: 15, move: 4, range: [1, 2], dmg: 8, armor: 0, speed: 5,
    ability: '—', cooldown: 0, blurb: 'Ash magic that ignores cover.',
  },
  captain: {
    label: 'Ash Captain', glyph: 'C', hp: 34, move: 4, range: [1, 2], dmg: 9, armor: 1, speed: 6,
    ability: '—', cooldown: 0, blurb: 'The banner-thief. Defeat him to end the campaign.',
  },
};

const party = [
  { cls: 'warden', name: 'Mara' },
  { cls: 'lancer', name: 'Tobin' },
  { cls: 'archer', name: 'Sella' },
  { cls: 'adept', name: 'Ivo' },
  { cls: 'medic', name: 'Noor' },
];

export const MAPS = [
  {
    title: 'Map 1 · Ember Ford',
    objective: 'Defeat the raiding party holding the ford.',
    rows: [
      '....F.~~.F..',
      '.F....~~...R',
      '..H.F.~~.F..',
      '....F.~~....',
      '.F...=====F.',
      '..H...~~..F.',
      '....F.~~....',
      '.F....~~.H..',
      '....F.~~.F..',
    ],
    partyAt: [[1, 4], [1, 2], [0, 6], [2, 7], [1, 6]],
    foes: [
      { cls: 'raider', name: 'Raider', x: 9, y: 3 },
      { cls: 'raider', name: 'Raider', x: 9, y: 5 },
      { cls: 'slinger', name: 'Slinger', x: 10, y: 2 },
      { cls: 'brute', name: 'Brute', x: 8, y: 4 },
      { cls: 'hexer', name: 'Hexer', x: 10, y: 6 },
    ],
  },
  {
    title: 'Map 2 · Ashen Ridge',
    objective: 'Take the ridge. Hills and vents punish a straight charge.',
    rows: [
      '..F..HH..F..',
      '.R..H..H..V.',
      '....HH...F..',
      '.F..V..R....',
      '...HH..HH.F.',
      '.R...V...R..',
      '....HH..F...',
      '.F.H..H...V.',
      '..F..HH..F..',
    ],
    partyAt: [[1, 4], [1, 1], [0, 7], [2, 6], [1, 6]],
    foes: [
      { cls: 'raider', name: 'Raider', x: 9, y: 2 },
      { cls: 'raider', name: 'Raider', x: 9, y: 6 },
      { cls: 'slinger', name: 'Slinger', x: 10, y: 4 },
      { cls: 'slinger', name: 'Slinger', x: 8, y: 0 },
      { cls: 'brute', name: 'Brute', x: 8, y: 4 },
      { cls: 'hexer', name: 'Hexer', x: 10, y: 7 },
    ],
  },
  {
    title: 'Map 3 · The Banner Keep',
    objective: 'Storm the gate and defeat the Ash Captain.',
    rows: [
      '....F##..F..',
      '.F...#..R...',
      '..H..#.V....',
      '....F#..F...',
      '.F......==..',
      '....F#..F...',
      '..R..#.V....',
      '.F...#..R...',
      '....F##..F..',
    ],
    partyAt: [[1, 4], [1, 2], [0, 6], [2, 7], [1, 6]],
    foes: [
      { cls: 'captain', name: 'Ash Captain', x: 10, y: 4 },
      { cls: 'brute', name: 'Gate Brute', x: 8, y: 4 },
      { cls: 'raider', name: 'Raider', x: 8, y: 2 },
      { cls: 'raider', name: 'Raider', x: 8, y: 6 },
      { cls: 'hexer', name: 'Hexer', x: 10, y: 1 },
      { cls: 'slinger', name: 'Slinger', x: 10, y: 7 },
    ],
  },
];

export { party as PARTY };
