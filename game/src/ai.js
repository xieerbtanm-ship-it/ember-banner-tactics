// Enemy AI: for one enemy unit, score every tile it can reach against
// every hero it could hit from there, and pick the best trade — expected
// damage and kills, minus how exposed the tile leaves it. With no shot
// available it advances on the nearest hero, favouring cover.

import { CLASSES } from './config.js';
import { living } from './state.js';
import { reachableTiles, pathTo, canAttackFrom, forecastAttack, terrainAt, terrainChar, manhattan } from './rules.js';

function exposure(s, enemy, x, y) {
  // Rough threat: heroes who could reach-and-hit this tile next phase.
  let threat = 0;
  for (const hero of living(s, 'player')) {
    const reach = CLASSES[hero.cls].move + CLASSES[hero.cls].range[1];
    if (manhattan(hero.x, hero.y, x, y) <= reach) threat += CLASSES[hero.cls].dmg * 0.35;
  }
  if (terrainAt(s, x, y).cover) threat *= 0.7;
  if (terrainChar(s, x, y) === 'H') threat *= 0.85;
  return threat;
}

export function planEnemyMove(s, enemy) {
  const reach = reachableTiles(s, enemy);
  const heroes = living(s, 'player');
  let best = null;

  for (const node of reach.values()) {
    const coverBonus = terrainAt(s, node.x, node.y).cover * 0.04;
    const hillBonus = terrainChar(s, node.x, node.y) === 'H' ? 0.8 : 0;
    const ventPenalty = terrainChar(s, node.x, node.y) === 'V' ? 4 : 0;
    const safe = coverBonus + hillBonus - ventPenalty - exposure(s, enemy, node.x, node.y) * 0.22;

    for (const hero of heroes) {
      if (!canAttackFrom(s, enemy, node.x, node.y, hero)) continue;
      const f = forecastAttack(s, enemy, node.x, node.y, hero);
      const expected = (f.hit / 100) * f.dmg;
      let score = expected * 2 + safe;
      if (f.kills) score += 14;
      if (hero.cls === 'medic') score += 2.5; // cut the healing first
      if (hero.cls === 'archer' || hero.cls === 'adept') score += 1.2;
      score += (1 - hero.hp / hero.maxHp) * 3; // finish the wounded
      if (!best || score > best.score) {
        best = { score, dest: { x: node.x, y: node.y }, targetId: hero.id, path: pathTo(reach, node.x, node.y) };
      }
    }
  }
  if (best) return best;

  // No attack available: close on the nearest hero, ending in cover if free.
  let advance = null;
  for (const node of reach.values()) {
    const nearest = Math.min(...heroes.map((h) => manhattan(node.x, node.y, h.x, h.y)));
    const score = -nearest * 2 + terrainAt(s, node.x, node.y).cover * 0.05
      - (terrainChar(s, node.x, node.y) === 'V' ? 4 : 0);
    if (!advance || score > advance.score) {
      advance = { score, dest: { x: node.x, y: node.y }, targetId: null, path: pathTo(reach, node.x, node.y) };
    }
  }
  return advance;
}

// Enemies act fastest-first, matching the turn-order strip.
export function enemyOrder(s) {
  return living(s, 'enemy').sort((a, b) => CLASSES[b.cls].speed - CLASSES[a.cls].speed);
}
