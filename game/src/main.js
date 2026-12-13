// Game orchestration: selection, movement, combat resolution, abilities,
// the enemy phase, campaign flow between maps, and the render loop.
// Rules live in rules.js, enemy planning in ai.js, drawing in render.js.

import { CLASSES, MAPS } from './config.js';
import { createBattle, selected, unitAt, unitById, living, say, floatText } from './state.js';
import {
  reachableTiles, pathTo, canAttackFrom, forecastAttack, missReason,
  canHealFrom, HEAL_AMOUNT, terrainChar, manhattan, key,
} from './rules.js';
import { planEnemyMove, enemyOrder } from './ai.js';
import { drawScene } from './render.js';
import { attachInput } from './input.js';
import { sfx, toggleMute } from './audio.js';
import { applyShot, SHOT_MAP } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261214;
const shot = params.get('shot');

let campaignStats = { dealt: 0, taken: 0, kos: 0 };
let mapStartHp = null;
let state;

function newBattle(mapIndex, carryHp, overlay = null) {
  mapStartHp = carryHp;
  state = createBattle(mapIndex, seed, carryHp);
  state.overlay = overlay;
  state.stats = { ...campaignStats };
  refreshReachable();
  announce();
}
function announce() {
  if (statusEl) statusEl.textContent = state.log[state.log.length - 1] ?? '';
}
function refreshReachable() {
  const sel = selected(state);
  state.reachable = sel?.alive && sel.side === 'player' && !sel.moved && state.phase === 'player'
    ? reachableTiles(state, sel)
    : new Map();
}
function select(unit) {
  state.selectedId = unit.id;
  state.cursor = { x: unit.x, y: unit.y };
  state.preview = null;
  state.abilityMode = null;
  refreshReachable();
}

// ---------- animation helpers ----------
const tweens = [];
function animate(duration, fn) {
  return new Promise((resolve) => tweens.push({ t: 0, duration, fn, resolve }));
}
const wait = (seconds) => animate(seconds, () => {});
async function slideAlong(unit, path) {
  for (const step of path.slice(1)) {
    const fromX = unit.px, fromY = unit.py;
    sfx.step();
    await animate(0.13, (t) => {
      unit.px = fromX + (step.x - fromX) * t;
      unit.py = fromY + (step.y - fromY) * t;
    });
    unit.x = step.x; unit.y = step.y; unit.px = step.x; unit.py = step.y;
  }
}

// ---------- combat ----------
function checkBattleEnd() {
  if (state.phase === 'over') return true;
  if (living(state, 'enemy').length === 0) {
    state.phase = 'over';
    campaignStats = { ...state.stats };
    const last = state.mapIndex === MAPS.length - 1;
    state.overlay = last ? 'victory' : 'mapwin';
    say(state, last ? 'The Ash Captain falls — the banner flies again!' : `${state.map.title} won!`);
    sfx.win();
    announce();
    return true;
  }
  if (living(state, 'player').length === 0) {
    state.phase = 'over';
    state.overlay = 'defeat';
    say(state, 'All heroes have fallen.');
    sfx.lose();
    announce();
    return true;
  }
  return false;
}

async function resolveAttack(attacker, defender, isCounter = false) {
  const f = forecastAttack(state, attacker, attacker.x, attacker.y, defender);
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  if (dist > 1) {
    state.shots.push({
      x1: attacker.x, y1: attacker.y, x2: defender.x, y2: defender.y, t: 0,
      colour: attacker.cls === 'adept' || attacker.cls === 'hexer' ? '#ffb03c' : '#f3e9d2',
    });
    if (attacker.cls === 'adept' || attacker.cls === 'hexer') sfx.magic(); else sfx.arrow();
    await wait(0.3);
  } else sfx.melee();
  defender.flash = 0.9;
  const roll = state.rng() * 100;
  if (roll < f.hit) {
    const crit = state.rng() * 100 < f.crit;
    const dmg = crit ? f.critDmg : f.dmg;
    defender.hp = Math.max(0, defender.hp - dmg);
    if (attacker.side === 'player') state.stats.dealt += dmg; else state.stats.taken += dmg;
    floatText(state, defender.x, defender.y, crit ? `CRIT -${dmg}` : `-${dmg}`, crit ? '#ffb03c' : '#ff8a7a');
    say(state, `${isCounter ? 'Counter: ' : ''}${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' (critical!)' : ''} — ${f.hit}% shot landed.`);
    if (defender.hp <= 0) {
      defender.alive = false;
      if (attacker.side === 'player') state.stats.kos++;
      floatText(state, defender.x, defender.y, 'KO', '#e8b64c');
      say(state, `${defender.name} is down!`);
      sfx.ko();
    }
  } else {
    floatText(state, defender.x, defender.y, 'MISS', '#ffd98a');
    say(state, `${attacker.name} misses ${defender.name} (${f.hit}%) — ${missReason(f)}.`);
    sfx.miss();
  }
  attacker.aimed = false;
  announce();
  await wait(0.38);
  if (checkBattleEnd()) return;
  // Counterattack: defender still standing, attacker in its range, once a round.
  if (!isCounter && defender.alive && !defender.countered &&
      canAttackFrom(state, defender, defender.x, defender.y, attacker)) {
    defender.countered = true;
    await resolveAttack(defender, attacker, true);
  }
}

async function playerAttack(defender) {
  const attacker = selected(state);
  state.busy = true;
  state.preview = null;
  attacker.acted = true;
  await resolveAttack(attacker, defender);
  state.busy = false;
  afterHeroActs(attacker);
}
function afterHeroActs(unit) {
  if (state.phase !== 'player') return;
  const next = living(state, 'player').find((u) => !u.acted && u.id !== unit.id);
  if (unit.acted && next) select(next); else refreshReachable();
  if (living(state, 'player').every((u) => u.acted)) {
    say(state, 'All heroes have acted — press E or End Turn.');
    announce();
  }
}

// ---------- player actions ----------
async function moveSelectedTo(x, y) {
  const sel = selected(state);
  const node = state.reachable.get(key(x, y));
  if (!node) return;
  const path = pathTo(state.reachable, x, y);
  state.busy = true;
  state.preview = null;
  sel.moveSpent = node.cost;
  await slideAlong(sel, path);
  sel.moved = true;
  state.cursor = { x, y };
  say(state, `${sel.name} moves to ${terrainName(x, y)}${sel.cls === 'lancer' && sel.moveSpent >= 3 ? ' — charge ready (+3 damage)' : ''}.`);
  announce();
  state.busy = false;
  refreshReachable();
}
const terrainName = (x, y) => ({ '.': 'open ground', F: 'the pinewood', H: 'high ground', '=': 'the bridge', R: 'the ruins', V: 'an ember vent' }[terrainChar(state, x, y)] ?? 'the field');

function previewAttack(defender) {
  const attacker = selected(state);
  const forecast = forecastAttack(state, attacker, attacker.x, attacker.y, defender);
  const counter = canAttackFrom(state, defender, defender.x, defender.y, attacker) && !defender.countered
    ? forecastAttack(state, defender, defender.x, defender.y, attacker)
    : null;
  state.preview = { attackerId: attacker.id, defenderId: defender.id, forecast, counter };
  sfx.select();
}

async function castNova(tx, ty) {
  const caster = selected(state);
  state.busy = true;
  state.abilityMode = null;
  caster.acted = true;
  caster.cooldown = CLASSES.adept.cooldown;
  sfx.nova();
  state.shots.push({ x1: caster.x, y1: caster.y, x2: tx, y2: ty, t: 0, colour: '#ff8a3c' });
  await wait(0.3);
  const blast = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: tx + dx, y: ty + dy }));
  let hitAny = false;
  for (const tile of blast) {
    const victim = unitAt(state, tile.x, tile.y);
    if (!victim || victim.id === caster.id) continue;
    hitAny = true;
    victim.flash = 0.9;
    if (state.rng() * 100 < 90) {
      victim.hp = Math.max(0, victim.hp - 6);
      if (victim.side === 'enemy') state.stats.dealt += 6; else state.stats.taken += 6;
      floatText(state, victim.x, victim.y, '-6', '#ffb03c');
      say(state, `Ember Nova scorches ${victim.name} for 6${victim.side === 'player' ? ' (friendly fire!)' : ''}.`);
      if (victim.hp <= 0) { victim.alive = false; if (victim.side === 'enemy') state.stats.kos++; say(state, `${victim.name} is down!`); }
    } else {
      floatText(state, victim.x, victim.y, 'MISS', '#ffd98a');
      say(state, `Ember Nova misses ${victim.name} — it dives clear of the blast.`);
    }
  }
  if (!hitAny) say(state, 'Ember Nova bursts on empty ground.');
  announce();
  await wait(0.4);
  state.busy = false;
  if (!checkBattleEnd()) afterHeroActs(caster);
}

async function healAlly(ally) {
  const medic = selected(state);
  state.busy = true;
  medic.acted = true;
  const amount = Math.min(HEAL_AMOUNT, ally.maxHp - ally.hp);
  ally.hp += amount;
  ally.flash = 0.7;
  floatText(state, ally.x, ally.y, `+${amount} HP`, '#7fc95e');
  say(state, `Noor mends ${ally.name} for ${amount} HP.`);
  sfx.heal();
  announce();
  await wait(0.35);
  state.busy = false;
  afterHeroActs(medic);
}

function useAbility() {
  const sel = selected(state);
  if (!sel || sel.side !== 'player' || sel.acted || state.phase !== 'player' || state.busy) return;
  if (sel.cls === 'warden' && sel.cooldown === 0) {
    sel.acted = true;
    sel.cooldown = CLASSES.warden.cooldown;
    let covered = 0;
    for (const ally of living(state, 'player')) {
      if (manhattan(ally.x, ally.y, sel.x, sel.y) <= 1) { ally.guardedBy = true; covered++; }
    }
    floatText(state, sel.x, sel.y, 'SHIELD WALL', '#9ad1ff');
    say(state, `Mara raises Shield Wall — ${covered} hero(es) take -3 damage until your next turn.`);
    sfx.turn();
    announce();
    afterHeroActs(sel);
  } else if (sel.cls === 'archer' && sel.cooldown === 0 && !sel.aimed) {
    sel.aimed = true;
    sel.cooldown = CLASSES.archer.cooldown;
    floatText(state, sel.x, sel.y, 'AIMED', '#ffd98a');
    say(state, 'Sella aims: her next shot gets +20% hit and +3 damage.');
    sfx.select();
    announce();
  } else if (sel.cls === 'adept' && sel.cooldown === 0) {
    state.abilityMode = state.abilityMode === 'nova' ? null : 'nova';
    state.preview = null;
    say(state, state.abilityMode ? 'Ember Nova: click a tile in range 2 — the blast hits a cross, friend or foe.' : 'Ember Nova lowered.');
    announce();
  } else if (sel.cooldown > 0) {
    say(state, `${CLASSES[sel.cls].ability} is ready in ${sel.cooldown} turn(s).`);
    announce();
  } else {
    say(state, `${sel.name}'s ${CLASSES[sel.cls].ability} is passive — ${CLASSES[sel.cls].blurb}`);
    announce();
  }
}

function waitUnit() {
  const sel = selected(state);
  if (!sel || sel.side !== 'player' || sel.acted) return;
  sel.acted = true;
  sel.moved = true;
  state.preview = null;
  say(state, `${sel.name} holds position.`);
  announce();
  afterHeroActs(sel);
}

// ---------- turn flow ----------
async function endTurn() {
  if (state.phase !== 'player' || state.busy || state.overlay) return;
  state.busy = true;
  state.preview = null;
  state.abilityMode = null;
  for (const u of living(state, 'player')) {
    u.aimed = false;
    if (terrainChar(state, u.x, u.y) === 'V') {
      u.hp = Math.max(0, u.hp - 3);
      state.stats.taken += 3;
      floatText(state, u.x, u.y, '-3 vent', '#ff8a3c');
      say(state, `${u.name} is scorched by the ember vent for 3.`);
      if (u.hp <= 0) { u.alive = false; say(state, `${u.name} is down!`); }
    }
  }
  if (checkBattleEnd()) { state.busy = false; return; }
  state.phase = 'enemy';
  for (const u of state.units) { u.acted = false; u.countered = false; }
  state.banner = { text: 'ENEMY TURN', sub: state.map.title, t: 0 };
  sfx.turn();
  say(state, `— Enemy turn ${state.turn} —`);
  announce();
  await wait(0.85);

  for (const enemy of enemyOrder(state)) {
    if (state.phase === 'over') break;
    if (!enemy.alive) continue;
    select(enemy);
    const plan = planEnemyMove(state, enemy);
    if (plan?.path?.length > 1) {
      enemy.moveSpent = plan.path.length - 1;
      await slideAlong(enemy, plan.path);
    }
    enemy.moved = true;
    const target = plan?.targetId ? unitById(state, plan.targetId) : null;
    if (target?.alive && canAttackFrom(state, enemy, enemy.x, enemy.y, target)) {
      enemy.acted = true;
      await resolveAttack(enemy, target);
    } else {
      enemy.acted = true;
      say(state, `${enemy.name} advances${target ? '' : ' toward your line'}.`);
      announce();
      await wait(0.22);
    }
    if (terrainChar(state, enemy.x, enemy.y) === 'V' && enemy.alive) {
      enemy.hp = Math.max(0, enemy.hp - 3);
      floatText(state, enemy.x, enemy.y, '-3 vent', '#ff8a3c');
      say(state, `${enemy.name} ends on an ember vent and takes 3.`);
      if (enemy.hp <= 0) { enemy.alive = false; state.stats.kos++; say(state, `${enemy.name} is down!`); }
      announce();
      await wait(0.3);
    }
    if (checkBattleEnd()) break;
  }
  state.busy = false;
  if (state.phase === 'over') return;

  state.turn++;
  state.phase = 'player';
  for (const u of state.units) {
    u.moved = false; u.acted = false; u.moveSpent = 0; u.countered = false;
    u.guardedBy = false;
    if (u.cooldown > 0) u.cooldown--;
  }
  const first = living(state, 'player')[0];
  if (first) select(first);
  state.banner = { text: `TURN ${state.turn}`, sub: 'Your move', t: 0 };
  sfx.turn();
  say(state, `— Your turn ${state.turn} —`);
  announce();
  refreshReachable();
}

function restartMap() {
  campaignStats = { dealt: 0, taken: 0, kos: 0 };
  // Keep campaign totals honest on a retry of map 1; later maps restart fresh-scored.
  newBattle(state.mapIndex, mapStartHp);
  say(state, `${state.map.title} restarted.`);
  announce();
}

function overlayAction() {
  if (state.overlay === 'title') {
    state.overlay = null;
    state.banner = { text: state.map.title.toUpperCase(), sub: state.map.objective, t: 0 };
    sfx.turn();
  } else if (state.overlay === 'mapwin') {
    const carry = {};
    for (const u of living(state, 'player')) carry[u.name] = Math.min(u.maxHp, u.hp + 6);
    // A hero who fell on the won map returns at half health.
    for (const u of state.units) if (u.side === 'player' && !u.alive) carry[u.name] = Math.ceil(u.maxHp / 2);
    newBattle(state.mapIndex + 1, carry);
    state.banner = { text: state.map.title.toUpperCase(), sub: state.map.objective, t: 0 };
    sfx.turn();
  } else if (state.overlay === 'victory') {
    campaignStats = { dealt: 0, taken: 0, kos: 0 };
    newBattle(0, null);
    state.banner = { text: state.map.title.toUpperCase(), sub: state.map.objective, t: 0 };
  } else if (state.overlay === 'defeat') {
    restartMap();
  }
  refreshReachable();
}

// ---------- input ----------
function onTile(x, y) {
  if (state.busy || state.overlay || state.phase !== 'player') return;
  state.cursor = { x, y };
  const sel = selected(state);
  const clicked = unitAt(state, x, y);

  if (state.abilityMode === 'nova' && sel?.cls === 'adept') {
    if (manhattan(sel.x, sel.y, x, y) >= 1 && manhattan(sel.x, sel.y, x, y) <= 2) castNova(x, y);
    else { say(state, 'Ember Nova reaches range 2.'); announce(); }
    return;
  }
  if (clicked?.side === 'player') {
    if (sel?.cls === 'medic' && !sel.acted && clicked.id !== sel.id && canHealFrom(state, sel, sel.x, sel.y, clicked)) {
      healAlly(clicked);
      return;
    }
    select(clicked);
    sfx.select();
    return;
  }
  if (clicked?.side === 'enemy') {
    if (sel?.side === 'player' && !sel.acted && canAttackFrom(state, sel, sel.x, sel.y, clicked)) {
      if (state.preview?.defenderId === clicked.id) playerAttack(clicked);
      else previewAttack(clicked);
    } else {
      select(clicked); // inspect the enemy: stats in the sidebar
      say(state, `${clicked.name}: ${CLASSES[clicked.cls].blurb}`);
      announce();
    }
    return;
  }
  if (sel?.side === 'player' && !sel.moved && state.reachable.has(key(x, y))) {
    moveSelectedTo(x, y);
  } else {
    state.preview = null;
  }
}

function onButton(id) {
  if (id === 'overlay') overlayAction();
  else if (id === 'end') endTurn();
  else if (id === 'ability') useAbility();
  else if (id === 'wait') waitUnit();
  else if (id === 'restart' && !state.busy) restartMap();
}

function onKey(action) {
  if (state.overlay) {
    if (action === 'confirm' || action === 'wait') overlayAction();
    return;
  }
  if (action === 'mute') { say(state, toggleMute() ? 'Sound off.' : 'Sound on.'); announce(); return; }
  if (state.busy) return;
  const c = state.cursor;
  if (action === 'up') c.y = Math.max(0, c.y - 1);
  else if (action === 'down') c.y = Math.min(8, c.y + 1);
  else if (action === 'left') c.x = Math.max(0, c.x - 1);
  else if (action === 'right') c.x = Math.min(11, c.x + 1);
  else if (action === 'confirm') onTile(c.x, c.y);
  else if (action === 'next') {
    const heroes = living(state, 'player').filter((u) => !u.acted);
    const pool = heroes.length ? heroes : living(state, 'player');
    const idx = pool.findIndex((u) => u.id === state.selectedId);
    if (pool.length) { select(pool[(idx + 1) % pool.length]); sfx.select(); }
  } else if (action === 'cancel') { state.preview = null; state.abilityMode = null; }
  else if (action === 'end') endTurn();
  else if (action === 'ability') useAbility();
  else if (action === 'wait') waitUnit();
  else if (action === 'restart') restartMap();
  state.hover = { ...state.cursor };
}

// ---------- boot & loop ----------
if (shot && SHOT_MAP[shot] !== undefined) {
  newBattle(SHOT_MAP[shot], null);
  applyShot(state, shot);
  refreshReachable();
} else {
  newBattle(0, null, 'title');
}
attachInput(canvas, {
  onTile,
  onButton,
  onKey,
  onHover: (tile) => { state.hover = tile; if (tile) state.cursor = { ...tile }; },
  overlayOpen: () => !!state.overlay,
});

// Small handle for scripted play-tests; not used by the game itself.
window.__ember = { get state() { return state; }, onTile, onButton, onKey, endTurn };

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    tw.t += dt;
    tw.fn(Math.min(1, tw.t / tw.duration));
    if (tw.t >= tw.duration) { tweens.splice(i, 1); tw.resolve(); }
  }
  for (const f of state.floats) f.t += dt;
  state.floats = state.floats.filter((f) => f.t < 1.25);
  for (const sh of state.shots) sh.t += dt;
  state.shots = state.shots.filter((sh) => sh.t < 0.34);
  for (const u of state.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 2.2);
  if (state.banner) {
    state.banner.t += dt;
    if (state.banner.t > 1.7) state.banner = null;
  }
  drawScene(ctx, state, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
