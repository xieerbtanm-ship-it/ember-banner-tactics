// Battle state: who is on the board, whose phase it is, and the small
// transient bits (log, floating text, preview) the renderer reads.

import { CLASSES, MAPS, PARTY } from './config.js';

// Small seeded RNG so battles (and screenshots) are reproducible.
export function makeRng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let nextId = 1;
export function makeUnit(cls, name, side, x, y, carryHp) {
  const c = CLASSES[cls];
  return {
    id: nextId++, cls, name, side, x, y,
    hp: carryHp ? Math.max(1, Math.min(c.hp, carryHp)) : c.hp,
    maxHp: c.hp, moved: false, acted: false, moveSpent: 0,
    cooldown: 0, aimed: false, guarding: false, alive: true,
    px: x, py: y, // pixel-space position in tiles, for slide animation
    flash: 0,
  };
}

// carryHp: { [partyName]: hp } from the previous map, or null for a fresh run.
export function createBattle(mapIndex, seed, carryHp) {
  const map = MAPS[mapIndex];
  const units = [];
  PARTY.forEach((p, i) => {
    const [x, y] = map.partyAt[i];
    units.push(makeUnit(p.cls, p.name, 'player', x, y, carryHp?.[p.name]));
  });
  for (const f of map.foes) units.push(makeUnit(f.cls, f.name, 'enemy', f.x, f.y));
  return {
    mapIndex, map, units,
    rng: makeRng(seed + mapIndex * 7919),
    phase: 'player', // 'player' | 'enemy' | 'over'
    turn: 1,
    selectedId: units[0].id,
    cursor: { x: units[0].x, y: units[0].y },
    hover: null,
    reachable: new Map(),
    preview: null, // { attackerId, defenderId, forecast, counter }
    abilityMode: null, // 'nova' while aiming Ember Nova
    log: [`${map.title} — ${map.objective}`],
    floats: [], // { x, y, text, colour, t }
    shots: [], // projectile streaks { x1,y1,x2,y2,t,colour }
    banner: null, // { text, sub, t }
    overlay: null, // 'title' | 'mapwin' | 'victory' | 'defeat'
    busy: false, // animation / enemy phase in progress: input locked
    stats: { dealt: 0, taken: 0, kos: 0 },
  };
}

export const unitById = (s, id) => s.units.find((u) => u.id === id);
export const unitAt = (s, x, y) => s.units.find((u) => u.alive && u.x === x && u.y === y);
export const living = (s, side) => s.units.filter((u) => u.alive && u.side === side);
export const selected = (s) => unitById(s, s.selectedId);

export function say(s, line) {
  s.log.push(line);
  if (s.log.length > 40) s.log.splice(0, s.log.length - 40);
}

export function floatText(s, x, y, text, colour) {
  s.floats.push({ x, y, text, colour, t: 0 });
}
