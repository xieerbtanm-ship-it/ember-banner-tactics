// Pure tactics rules: movement reach, line of sight, and the attack
// forecast (hit chance + damage, with every modifier named so the UI can
// explain a miss). No rendering, no input — main.js applies the results.

import { COLS, ROWS, TERRAIN, CLASSES } from './config.js';
import { unitAt, living } from './state.js';

export const key = (x, y) => `${x},${y}`;
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);
export const terrainAt = (s, x, y) => TERRAIN[s.map.rows[y][x]];
export const terrainChar = (s, x, y) => s.map.rows[y][x];

// Dijkstra over terrain costs. Enemies block passage; allies can be passed
// through but not stopped on. Returns Map key -> { cost, prev }.
export function reachableTiles(s, unit) {
  const budget = CLASSES[unit.cls].move;
  const best = new Map([[key(unit.x, unit.y), { cost: 0, prev: null, x: unit.x, y: unit.y }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const step = terrainAt(s, x, y).cost;
      if (!isFinite(step)) continue;
      const occupant = unitAt(s, x, y);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const k = key(x, y);
      if (!best.has(k) || cost < best.get(k).cost) {
        best.set(k, { cost, prev: key(cur.x, cur.y), x, y });
        queue.push({ x, y, cost });
      }
    }
  }
  // Cannot end on an occupied tile (other than your own start).
  for (const [k, v] of best) {
    const occ = unitAt(s, v.x, v.y);
    if (occ && occ.id !== unit.id) best.delete(k);
  }
  return best;
}

export function pathTo(reach, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) {
    const node = reach.get(k);
    if (!node) return [];
    path.unshift({ x: node.x, y: node.y });
    k = node.prev;
  }
  return path;
}

// Walls block shots; forest gives cover instead of blocking.
export function lineBlocked(s, ax, ay, bx, by) {
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(ax + ((bx - ax) * i) / steps);
    const y = Math.round(ay + ((by - ay) * i) / steps);
    if ((x === ax && y === ay) || (x === bx && y === by)) continue;
    if (inBoard(x, y) && terrainChar(s, x, y) === '#') return true;
  }
  return false;
}

export function canAttackFrom(s, attacker, ax, ay, defender) {
  const [lo, hi] = CLASSES[attacker.cls].range;
  const d = manhattan(ax, ay, defender.x, defender.y);
  if (d < lo || d > hi) return false;
  if (d > 1 && lineBlocked(s, ax, ay, defender.x, defender.y)) return false;
  return true;
}

// Tiles the selected unit could attack from where it stands (for overlay).
export function attackTiles(s, unit) {
  const [lo, hi] = CLASSES[unit.cls].range;
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = manhattan(unit.x, unit.y, x, y);
    if (d >= lo && d <= hi && !(d > 1 && lineBlocked(s, unit.x, unit.y, x, y))) tiles.push({ x, y });
  }
  return tiles;
}

const isMagic = (u) => u.cls === 'adept' || u.cls === 'hexer';

// The full forecast from a hypothetical attacker position (ax, ay).
// mods lists every modifier with its sign, for the preview panel and log.
export function forecastAttack(s, attacker, ax, ay, defender) {
  const cls = CLASSES[attacker.cls];
  const dist = manhattan(ax, ay, defender.x, defender.y);
  const mods = [];
  let hit = dist === 1 ? 88 : 82;
  mods.push({ label: dist === 1 ? 'Melee' : 'Ranged', hit, dmg: 0 });

  const defTerrain = terrainAt(s, defender.x, defender.y);
  if (defTerrain.cover && !isMagic(attacker)) {
    hit -= defTerrain.cover;
    mods.push({ label: `${defTerrain.name} cover`, hit: -defTerrain.cover, dmg: 0 });
  } else if (defTerrain.cover && isMagic(attacker)) {
    mods.push({ label: 'Magic ignores cover', hit: 0, dmg: 0 });
  }
  const attHill = terrainChar(s, ax, ay) === 'H';
  const defHill = terrainChar(s, defender.x, defender.y) === 'H';
  if (attHill) { hit += 15; mods.push({ label: 'High ground', hit: 15, dmg: dist > 1 ? 1 : 0 }); }
  if (defHill && !attHill) { hit -= 10; mods.push({ label: 'Target uphill', hit: -10, dmg: 0 }); }
  if (dist > 2) { const p = (dist - 2) * 5; hit -= p; mods.push({ label: 'Long shot', hit: -p, dmg: 0 }); }

  // Flanking: another of the attacker's allies beside the defender.
  const flanked = living(s, attacker.side).some(
    (u) => u.id !== attacker.id && manhattan(u.x, u.y, defender.x, defender.y) === 1,
  );
  if (flanked) { hit += 10; mods.push({ label: 'Flanked', hit: 10, dmg: 2 }); }

  // Banner aura: a medic standing beside the attacker.
  const bannered = attacker.cls !== 'medic' && living(s, attacker.side).some(
    (u) => u.cls === 'medic' && manhattan(u.x, u.y, attacker.x, attacker.y) === 1,
  );
  if (bannered) { hit += 10; mods.push({ label: 'Banner aura', hit: 10, dmg: 0 }); }

  if (attacker.aimed) { hit += 20; mods.push({ label: 'Aimed shot', hit: 20, dmg: 3 }); }
  const charged = attacker.cls === 'lancer' && attacker.moveSpent >= 3;
  if (charged) mods.push({ label: 'Charge', hit: 0, dmg: 3 });

  let dmg = cls.dmg + mods.reduce((n, m) => n + m.dmg, 0);
  const armor = CLASSES[defender.cls].armor + (defender.guardedBy ? 3 : 0);
  if (armor) { dmg -= armor; mods.push({ label: defender.guardedBy ? 'Shield Wall + armour' : 'Armour', hit: 0, dmg: -armor }); }
  dmg = Math.max(1, dmg);
  hit = Math.max(30, Math.min(97, hit));
  return { hit, dmg, crit: 10, critDmg: Math.round(dmg * 1.5), mods, dist, kills: dmg >= defender.hp };
}

// Why a shot missed, in words, from the biggest negative modifier.
export function missReason(forecast) {
  const worst = forecast.mods.filter((m) => m.hit < 0).sort((a, b) => a.hit - b.hit)[0];
  return worst ? `${worst.label} ${worst.hit}%` : 'a clean dodge';
}

export const HEAL_AMOUNT = 9;
export function canHealFrom(s, medic, ax, ay, ally) {
  return medic.cls === 'medic' && ally.side === medic.side && ally.id !== medic.id &&
    ally.hp < ally.maxHp && manhattan(ax, ay, ally.x, ally.y) <= 2;
}
