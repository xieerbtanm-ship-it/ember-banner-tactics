// Deterministic screenshot scenes (?shot=cover|preview|enemy|victory).
// Each arranges a real mid-battle state — same units, rules and renderer
// as play — so the cover shows the game as it actually looks.

import { unitById, say, floatText } from './state.js';
import { forecastAttack, canAttackFrom } from './rules.js';

function place(s, name, x, y, hp) {
  const u = s.units.find((v) => v.name === name && v.alive) ?? s.units.find((v) => v.name === name);
  if (!u) return null;
  u.x = x; u.y = y; u.px = x; u.py = y;
  if (hp) u.hp = hp;
  return u;
}
function foe(s, cls, nth = 0) {
  return s.units.filter((u) => u.side === 'enemy' && u.cls === cls)[nth];
}
function setPreview(s, attacker, defender) {
  const forecast = forecastAttack(s, attacker, attacker.x, attacker.y, defender);
  let counter = null;
  if (canAttackFrom(s, defender, defender.x, defender.y, attacker)) {
    counter = forecastAttack(s, defender, defender.x, defender.y, attacker);
  }
  s.preview = { attackerId: attacker.id, defenderId: defender.id, forecast, counter };
  s.selectedId = attacker.id;
  s.cursor = { x: defender.x, y: defender.y };
  s.hover = { x: defender.x, y: defender.y };
}

export function applyShot(s, shot) {
  s.overlay = null;
  if (shot === 'cover') {
    s.turn = 3;
    const mara = place(s, 'Mara', 6, 4, 21);
    place(s, 'Tobin', 5, 3, 18);
    place(s, 'Sella', 4, 5, 17);
    place(s, 'Ivo', 3, 6, 13);
    place(s, 'Noor', 5, 5, 18);
    const brute = foe(s, 'brute'); brute.x = 7; brute.y = 4; brute.px = 7; brute.py = 4; brute.hp = 24;
    const r1 = foe(s, 'raider', 0); r1.x = 8; r1.y = 3; r1.px = 8; r1.py = 3; r1.hp = 12;
    const r2 = foe(s, 'raider', 1); r2.x = 9; r2.y = 5; r2.px = 9; r2.py = 5;
    s.log = [
      'Turn 3 — Mara holds the bridge while Sella covers from the bank.',
      'Slinger missed Tobin — Pinewood cover -25%.',
      'Mara to strike the Brute: check the preview, then click again.',
    ];
    s.stats = { dealt: 19, taken: 11, kos: 0 };
    setPreview(s, mara, brute);
  } else if (shot === 'preview') {
    s.turn = 4;
    const sella = place(s, 'Sella', 4, 4, 14); // on the ridge hill
    place(s, 'Mara', 4, 6, 19);
    place(s, 'Tobin', 6, 5, 21); // flanking the raider
    place(s, 'Ivo', 3, 4, 16);
    place(s, 'Noor', 5, 4, 15); // banner aura beside Sella
    const raider = foe(s, 'raider', 0); raider.x = 6; raider.y = 4; raider.px = 6; raider.py = 4; raider.hp = 18;
    const brute = foe(s, 'brute'); brute.x = 8; brute.y = 4; brute.px = 8; brute.py = 4; brute.hp = 27;
    s.log = [
      'Turn 4 — Sella takes the high ground above Ashen Ridge.',
      'Aimed Shot ready: +20% hit, +3 damage. Tobin flanks below.',
      'Preview shows every modifier before you commit.',
    ];
    s.stats = { dealt: 34, taken: 17, kos: 1 };
    sella.aimed = true;
    setPreview(s, sella, raider);
  } else if (shot === 'enemy') {
    s.turn = 5;
    s.phase = 'enemy';
    s.busy = true;
    place(s, 'Mara', 9, 5, 16); // in the ruins
    place(s, 'Tobin', 7, 6, 12);
    place(s, 'Sella', 5, 2, 17);
    place(s, 'Ivo', 4, 6, 10);
    place(s, 'Noor', 5, 6, 18);
    const slinger = foe(s, 'slinger', 0); slinger.x = 9; slinger.y = 3; slinger.px = 9; slinger.py = 3;
    const brute = foe(s, 'brute'); brute.x = 10; brute.y = 4; brute.px = 10; brute.py = 4; brute.hp = 20;
    s.selectedId = slinger.id;
    s.cursor = { x: 9, y: 5 };
    s.banner = { text: 'ENEMY TURN', sub: 'The ridge party answers', t: 0.6 };
    s.log = [
      'Enemy turn — Slinger shoots at Mara in the ruins…',
      'Missed — Old ruins cover -20%. Positioning pays.',
      'Brute advances on Tobin. Noor should mend him next turn.',
    ];
    s.stats = { dealt: 41, taken: 23, kos: 2 };
    floatText(s, 9, 5, 'MISS · cover', '#ffd98a');
    s.floats[0].t = 0.35;
    s.shots.push({ x1: 9, y1: 3, x2: 9, y2: 5, t: 0.2, colour: '#ffd98a' });
  } else if (shot === 'victory') {
    s.turn = 7;
    s.phase = 'over';
    place(s, 'Mara', 9, 4, 14);
    place(s, 'Tobin', 8, 3, 11);
    place(s, 'Sella', 7, 5, 17);
    place(s, 'Ivo', 8, 6, 9);
    place(s, 'Noor', 8, 5, 16);
    for (const u of s.units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
    s.overlay = 'victory';
    s.log = ['The Ash Captain falls at the keep gate.', 'The Ember Banner flies again.'];
    s.stats = { dealt: 88, taken: 41, kos: 6 };
    say(s, 'Campaign complete — three maps, five heroes, one banner.');
  }
  return s;
}

export const SHOT_MAP = { cover: 0, preview: 1, enemy: 1, victory: 2 };
export { unitById };
