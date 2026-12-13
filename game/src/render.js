// All drawing: terrain, unit silhouettes, range overlays, the turn-order
// strip, sidebar cards (selected unit, damage preview, terrain), log and
// overlays. Reads state, never changes it. Art is canvas shapes only.

import { COLS, ROWS, TILE, BOARD_X, BOARD_Y, VIEW_W, VIEW_H, CLASSES, TERRAIN } from './config.js';
import { selected, unitById, living } from './state.js';
import { attackTiles, terrainAt, terrainChar, key, pathTo } from './rules.js';

export const SIDEBAR_X = 816;
export const BUTTONS = [
  { id: 'end', label: 'End Turn  (E)', x: SIDEBAR_X, y: 618, w: 214, h: 54, primary: true },
  { id: 'ability', label: 'Ability  (Q)', x: SIDEBAR_X + 226, y: 618, w: 214, h: 54 },
  { id: 'wait', label: 'Wait  (Space)', x: SIDEBAR_X, y: 684, w: 214, h: 44 },
  { id: 'restart', label: 'Restart map  (R)', x: SIDEBAR_X + 226, y: 684, w: 214, h: 44 },
];
export const OVERLAY_BUTTON = { x: VIEW_W / 2 - 150, y: 560, w: 300, h: 58 };

const INK = '#f3e9d2';
const DIM = '#b8ab90';
const PANEL = '#241d16';
const PANEL_EDGE = '#57452c';
const GOLD = '#e8b64c';
const TEAL = '#3fd0c0';
const RUST = '#e0574a';

const tilePx = (x) => BOARD_X + x * TILE;
const tilePy = (y) => BOARD_Y + y * TILE;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function panel(ctx, x, y, w, h, fill = PANEL) {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.5; ctx.stroke();
}
function text(ctx, str, x, y, size = 15, colour = INK, weight = 400, align = 'left', font = 'system-ui, sans-serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}
function wrap(ctx, str, x, y, maxW, size = 14, colour = DIM, lineH = 19) {
  ctx.font = `400 ${size}px system-ui, sans-serif`;
  const words = str.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(`${line} ${w}`).width > maxW && line) {
      text(ctx, line, x, yy, size, colour); line = w; yy += lineH;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) text(ctx, line, x, yy, size, colour);
  return yy + lineH;
}
const hash = (x, y, n) => {
  let h = (x * 374761393 + y * 668265263 + n * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return (h % 1000) / 1000;
};

// ---------- terrain ----------
function drawTerrain(ctx, s) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const px = tilePx(x), py = tilePy(y), ch = terrainChar(s, x, y);
    const base = (x + y) % 2 ? '#4a5d3a' : '#52663f';
    ctx.fillStyle = ch === '~' ? '#2e5f7a' : ch === '=' ? '#8a6b48' : ch === '#' ? '#5a5248' : base;
    ctx.fillRect(px, py, TILE, TILE);
    // deterministic speckle so the ground has texture, not flat colour
    ctx.fillStyle = 'rgba(0,0,0,0.13)';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(px + 6 + hash(x, y, i) * 50, py + 6 + hash(y, x, i + 9) * 50, 3, 2);
    }
    if (ch === 'F') {
      for (const [ox, oy, sc] of [[18, 40, 1], [40, 30, 1.25], [30, 50, 0.85]]) {
        ctx.fillStyle = '#5d4226'; ctx.fillRect(px + ox - 2, py + oy, 4, 9);
        ctx.fillStyle = '#2c4a2e';
        ctx.beginPath();
        ctx.moveTo(px + ox, py + oy - 26 * sc);
        ctx.lineTo(px + ox - 13 * sc, py + oy + 2);
        ctx.lineTo(px + ox + 13 * sc, py + oy + 2);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#38603a';
        ctx.beginPath();
        ctx.moveTo(px + ox, py + oy - 26 * sc);
        ctx.lineTo(px + ox - 8 * sc, py + oy - 8 * sc);
        ctx.lineTo(px + ox + 8 * sc, py + oy - 8 * sc);
        ctx.closePath(); ctx.fill();
      }
    } else if (ch === 'H') {
      ctx.strokeStyle = 'rgba(232,182,76,0.55)'; ctx.lineWidth = 2.5;
      for (const r of [10, 18, 26]) {
        ctx.beginPath(); ctx.arc(px + 32, py + 40, r, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      }
      ctx.fillStyle = '#d9c08a';
      ctx.beginPath(); ctx.moveTo(px + 32, py + 12); ctx.lineTo(px + 25, py + 24); ctx.lineTo(px + 39, py + 24); ctx.closePath(); ctx.fill();
    } else if (ch === '~') {
      ctx.strokeStyle = 'rgba(180,225,245,0.65)'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const wy = py + 16 + i * 16, off = hash(x, y, i) * 14;
        ctx.beginPath();
        ctx.moveTo(px + 6 + off, wy);
        ctx.quadraticCurveTo(px + 20 + off, wy - 5, px + 34 + off, wy);
        ctx.quadraticCurveTo(px + 46 + off, wy + 5, px + 56, wy);
        ctx.stroke();
      }
    } else if (ch === '=') {
      ctx.fillStyle = '#75572f';
      for (let i = 0; i < 4; i++) ctx.fillRect(px + 6 + i * 15, py + 8, 10, TILE - 16);
      ctx.fillStyle = '#4c3a20';
      ctx.fillRect(px + 2, py + 4, TILE - 4, 5); ctx.fillRect(px + 2, py + TILE - 9, TILE - 4, 5);
    } else if (ch === 'R') {
      ctx.fillStyle = '#9a8d76';
      ctx.fillRect(px + 10, py + 22, 9, 30); ctx.fillRect(px + 42, py + 14, 9, 38);
      ctx.fillRect(px + 8, py + 16, 13, 7); ctx.fillRect(px + 40, py + 8, 13, 7);
      ctx.fillRect(px + 24, py + 44, 16, 8);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(px + 14, py + 28, 3, 18); ctx.fillRect(px + 46, py + 20, 3, 24);
    } else if (ch === '#') {
      ctx.fillStyle = '#6d6355';
      ctx.fillRect(px + 4, py + 4, TILE - 8, TILE - 8);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(px + 4, py + 4 + i * 14); ctx.lineTo(px + TILE - 4, py + 4 + i * 14); ctx.stroke(); }
      ctx.fillStyle = '#7d7263';
      for (let i = 0; i < 4; i++) ctx.fillRect(px + 6 + i * 14, py + 2, 10, 8);
    } else if (ch === 'V') {
      ctx.fillStyle = '#3d2c22';
      ctx.beginPath(); ctx.ellipse(px + 32, py + 34, 22, 15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ff8a3c'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px + 14, py + 36); ctx.lineTo(px + 26, py + 30); ctx.lineTo(px + 34, py + 38); ctx.lineTo(px + 50, py + 30);
      ctx.stroke();
      ctx.fillStyle = '#ffc46b';
      ctx.beginPath(); ctx.ellipse(px + 32, py + 34, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(20,16,10,0.35)'; ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  }
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 3;
  ctx.strokeRect(BOARD_X - 1.5, BOARD_Y - 1.5, COLS * TILE + 3, ROWS * TILE + 3);
}

// ---------- overlays on the board ----------
function drawOverlays(ctx, s, time) {
  const sel = selected(s);
  const myPhase = s.phase === 'player' && !s.busy && !s.overlay;
  if (myPhase && sel?.alive && sel.side === 'player' && !sel.moved && !s.abilityMode) {
    for (const node of s.reachable.values()) {
      if (node.x === sel.x && node.y === sel.y) continue;
      const px = tilePx(node.x), py = tilePy(node.y);
      ctx.fillStyle = 'rgba(63,208,192,0.26)';
      ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(63,208,192,0.75)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
    }
    // path preview dots to the hovered reachable tile
    if (s.hover && s.reachable.has(key(s.hover.x, s.hover.y))) {
      ctx.fillStyle = '#eafffb';
      for (const p of pathTo(s.reachable, s.hover.x, s.hover.y).slice(1)) {
        ctx.beginPath(); ctx.arc(tilePx(p.x) + 32, tilePy(p.y) + 32, 4.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (myPhase && sel?.alive && sel.side === 'player' && !sel.acted) {
    // attack range: corner brackets only, so the board stays readable
    ctx.strokeStyle = s.abilityMode === 'nova' ? '#ff9a3c' : 'rgba(224,87,74,0.95)';
    ctx.lineWidth = 3;
    const tiles = s.abilityMode === 'nova'
      ? novaTiles(sel)
      : attackTiles(s, sel);
    for (const t of tiles) {
      const px = tilePx(t.x), py = tilePy(t.y), L = 13, o = 4;
      for (const [cx, cy, dx, dy] of [[px + o, py + o, 1, 1], [px + TILE - o, py + o, -1, 1], [px + o, py + TILE - o, 1, -1], [px + TILE - o, py + TILE - o, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * L);
        ctx.stroke();
      }
    }
    if (s.abilityMode === 'nova' && s.hover) {
      ctx.fillStyle = 'rgba(255,138,60,0.4)';
      for (const t of [{ x: s.hover.x, y: s.hover.y }, { x: s.hover.x + 1, y: s.hover.y }, { x: s.hover.x - 1, y: s.hover.y }, { x: s.hover.x, y: s.hover.y + 1 }, { x: s.hover.x, y: s.hover.y - 1 }]) {
        if (t.x >= 0 && t.y >= 0 && t.x < COLS && t.y < ROWS) ctx.fillRect(tilePx(t.x) + 2, tilePy(t.y) + 2, TILE - 4, TILE - 4);
      }
    }
  }
  if (sel?.alive) {
    const px = tilePx(sel.px), py = tilePy(sel.py);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(px + 32, py + 52, 24 + Math.sin(time / 260) * 2, 9, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (s.preview) {
    const d = unitById(s, s.preview.defenderId);
    if (d?.alive) {
      ctx.strokeStyle = RUST; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(tilePx(d.px) + 32, tilePy(d.py) + 52, 25, 10, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }
  // keyboard cursor
  const cx = tilePx(s.cursor.x), cy = tilePy(s.cursor.y);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5;
  const L = 15;
  for (const [ox, oy, dx, dy] of [[2, 2, 1, 1], [TILE - 2, 2, -1, 1], [2, TILE - 2, 1, -1], [TILE - 2, TILE - 2, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + ox + dx * L, cy + oy); ctx.lineTo(cx + ox, cy + oy); ctx.lineTo(cx + ox, cy + oy + dy * L);
    ctx.stroke();
  }
}

export function novaTiles(unit) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
    if (d >= 1 && d <= 2) tiles.push({ x, y });
  }
  return tiles;
}

// ---------- units ----------
function drawUnit(ctx, s, u, time) {
  const cx = tilePx(u.px) + 32;
  const bob = u.alive && !u.acted && s.phase === u.side ? Math.sin(time / 420 + u.id) * 1.6 : 0;
  const cy = tilePy(u.py) + 34 + bob;
  const hero = u.side === 'player';
  const main = hero ? '#2e7f86' : '#8c3a30';
  const dark = hero ? '#1d545c' : '#5f271f';
  const trim = hero ? GOLD : '#d98a4a';
  const skin = '#e8c39a';

  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(cx, tilePy(u.py) + 54, 19, 6, 0, 0, Math.PI * 2); ctx.fill();
  if (u.flash > 0) {
    ctx.fillStyle = `rgba(255,240,200,${Math.min(0.75, u.flash)})`;
    ctx.beginPath(); ctx.arc(cx, cy - 4, 27, 0, Math.PI * 2); ctx.fill();
  }
  ctx.save();
  if (u.acted && s.phase === u.side) ctx.globalAlpha = 0.55;
  const big = u.cls === 'brute' || u.cls === 'captain' ? 1.3 : 1.12;
  ctx.translate(cx, cy); ctx.scale(big, big);

  // legs / robe base
  if (['adept', 'medic', 'hexer'].includes(u.cls)) {
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(-13, 20); ctx.lineTo(-7, -8); ctx.lineTo(7, -8); ctx.lineTo(13, 20); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillStyle = dark;
    ctx.fillRect(-10, 6, 8, 15); ctx.fillRect(3, 6, 8, 15);
  }
  // torso
  ctx.fillStyle = main;
  rr(ctx, -12, -12, 24, 22, 6); ctx.fill();
  ctx.fillStyle = trim; ctx.fillRect(-12, 4, 24, 4);
  // head
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, -19, 8.5, 0, Math.PI * 2); ctx.fill();

  ctx.lineCap = 'round';
  if (u.cls === 'warden') {
    ctx.fillStyle = '#c9ced6'; ctx.beginPath(); ctx.arc(0, -21, 9, Math.PI, 0); ctx.fill();
    ctx.fillRect(-2, -33, 4, 6); // helm crest post
    ctx.fillStyle = trim; ctx.fillRect(-9, -34, 18, 4);
    // shield
    ctx.fillStyle = '#aeb6c2';
    ctx.beginPath(); ctx.moveTo(-22, -12); ctx.lineTo(-9, -12); ctx.lineTo(-9, 8); ctx.lineTo(-15.5, 17); ctx.lineTo(-22, 8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(-15.5, -2, 3.5, 0, Math.PI * 2); ctx.fill();
    // sword
    ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(13, -2); ctx.lineTo(24, -20); ctx.stroke();
  } else if (u.cls === 'lancer') {
    ctx.fillStyle = '#c9ced6'; ctx.beginPath(); ctx.arc(0, -21, 9, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(16, 18); ctx.lineTo(22, -34); ctx.stroke();
    ctx.fillStyle = '#e8ecf2';
    ctx.beginPath(); ctx.moveTo(22, -42); ctx.lineTo(17, -32); ctx.lineTo(27, -32); ctx.closePath(); ctx.fill();
    ctx.fillStyle = GOLD; // pennant
    ctx.beginPath(); ctx.moveTo(22, -32); ctx.lineTo(8, -27); ctx.lineTo(22, -21); ctx.closePath(); ctx.fill();
  } else if (u.cls === 'archer') {
    ctx.fillStyle = '#3f6b3a'; // hood
    ctx.beginPath(); ctx.arc(0, -20, 10.5, Math.PI * 0.95, Math.PI * 2.05); ctx.lineTo(8, -12); ctx.lineTo(-8, -12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(16, -6, 17, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2;
    const bx = 16 + Math.cos(1.25) * 17, by = -6 + Math.sin(1.25) * 17;
    ctx.beginPath(); ctx.moveTo(bx, -6 - Math.sin(1.25) * 17); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.arc(24, -6, 3, 0, Math.PI * 2); ctx.fill();
  } else if (u.cls === 'adept' || u.cls === 'hexer') {
    ctx.fillStyle = u.cls === 'adept' ? '#b3542e' : '#4a3555'; // pointed hat / cowl
    ctx.beginPath(); ctx.moveTo(-11, -22); ctx.lineTo(2, -42); ctx.lineTo(11, -22); ctx.closePath(); ctx.fill();
    ctx.fillRect(-13, -24, 26, 4);
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(17, 18); ctx.lineTo(19, -26); ctx.stroke();
    ctx.fillStyle = u.cls === 'adept' ? '#ffb03c' : '#c07fe8';
    ctx.beginPath(); ctx.arc(19, -31, 6 + Math.sin(time / 200 + u.id) * 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.arc(19, -31, 2.6, 0, Math.PI * 2); ctx.fill();
  } else if (u.cls === 'medic') {
    ctx.fillStyle = '#e8e2d2'; ctx.beginPath(); ctx.arc(0, -22, 9.5, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-18, 20); ctx.lineTo(-18, -38); ctx.stroke();
    ctx.fillStyle = '#f3e9d2'; ctx.fillRect(-18, -38, 24, 17); // banner
    ctx.fillStyle = '#c94f43';
    ctx.fillRect(-9, -35, 5, 11); ctx.fillRect(-12, -32, 11, 5);
  } else if (u.cls === 'raider') {
    ctx.fillStyle = '#3a3a42'; ctx.beginPath(); ctx.arc(0, -21, 9, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#d98a4a'; ctx.lineWidth = 3; // horns
    ctx.beginPath(); ctx.moveTo(-8, -24); ctx.quadraticCurveTo(-16, -30, -15, -20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -24); ctx.quadraticCurveTo(16, -30, 15, -20); ctx.stroke();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(13, 8); ctx.lineTo(22, -16); ctx.stroke();
    ctx.fillStyle = '#c9ced6';
    ctx.beginPath(); ctx.moveTo(22, -22); ctx.quadraticCurveTo(33, -14, 24, -4); ctx.lineTo(19, -12); ctx.closePath(); ctx.fill();
  } else if (u.cls === 'slinger') {
    ctx.fillStyle = '#6b5636'; ctx.fillRect(-10, -28, 20, 6); // headband
    ctx.strokeStyle = '#8a6b48'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(18, -16, 10, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#9a8d76'; ctx.beginPath(); ctx.arc(18, -26, 4, 0, Math.PI * 2); ctx.fill();
  } else if (u.cls === 'brute') {
    ctx.fillStyle = dark; rr(ctx, -19, -16, 38, 12, 6); ctx.fill(); // huge shoulders
    ctx.strokeStyle = '#e8e2d2'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-8, -25); ctx.quadraticCurveTo(-19, -34, -20, -22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -25); ctx.quadraticCurveTo(19, -34, 20, -22); ctx.stroke();
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(18, 12); ctx.lineTo(26, -18); ctx.stroke();
    ctx.fillStyle = '#8a8f99'; rr(ctx, 19, -30, 15, 15, 3); ctx.fill(); // maul head
  } else if (u.cls === 'captain') {
    ctx.fillStyle = '#2c2333'; // cape
    ctx.beginPath(); ctx.moveTo(-14, -14); ctx.lineTo(-22, 22); ctx.lineTo(2, 22); ctx.lineTo(-4, -14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = GOLD; // crown
    ctx.beginPath();
    ctx.moveTo(-9, -26); ctx.lineTo(-9, -36); ctx.lineTo(-4, -30); ctx.lineTo(0, -38); ctx.lineTo(4, -30); ctx.lineTo(9, -36); ctx.lineTo(9, -26);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(14, 6); ctx.lineTo(27, -24); ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(9, -2); ctx.lineTo(18, 3); ctx.stroke();
  }
  ctx.restore();

  // HP bar + class badge + name for heroes
  const bw = 46, bx = cx - bw / 2, by = tilePy(u.py) + 2;
  ctx.fillStyle = 'rgba(10,8,5,0.75)'; rr(ctx, bx - 1, by - 1, bw + 2, 9, 3); ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#7fc95e' : frac > 0.25 ? '#e8b64c' : '#e0574a';
  if (frac > 0) { rr(ctx, bx, by, bw * frac, 7, 3); ctx.fill(); }
  text(ctx, `${u.hp}`, cx, by + 7, 9, '#fff', 700, 'center');
  ctx.fillStyle = hero ? '#1d545c' : '#5f271f';
  ctx.beginPath(); ctx.arc(cx + 24, tilePy(u.py) + 50, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = trim; ctx.lineWidth = 1.5; ctx.stroke();
  text(ctx, CLASSES[u.cls].glyph, cx + 24, tilePy(u.py) + 54, 11, '#fff', 700, 'center');
  if (u.cooldown > 0) text(ctx, `Q${u.cooldown}`, cx - 24, tilePy(u.py) + 54, 10, GOLD, 700, 'center');
  if (u.guardedBy) text(ctx, '◆', cx - 24, tilePy(u.py) + 16, 13, '#fff', 400, 'center');
}

// ---------- chrome: top bar, sidebar, log ----------
function drawTopBar(ctx, s) {
  panel(ctx, 24, 16, VIEW_W - 48, 88);
  text(ctx, 'EMBER BANNER', 44, 52, 27, GOLD, 800, 'left', 'Georgia, serif');
  text(ctx, 'T A C T I C S', 46, 78, 13, DIM, 700);
  text(ctx, s.map.title, 300, 48, 19, INK, 700);
  const phaseLabel = s.phase === 'over' ? 'Battle over'
    : s.phase === 'player' ? `Turn ${s.turn} · Your move` : `Turn ${s.turn} · Enemy move`;
  text(ctx, phaseLabel, 300, 76, 15, s.phase === 'player' ? TEAL : RUST, 700);

  // turn-order strip: heroes by speed, then foes by speed
  text(ctx, 'TURN ORDER', 560, 40, 11, DIM, 700);
  const order = [
    ...living(s, 'player').sort((a, b) => CLASSES[b.cls].speed - CLASSES[a.cls].speed),
    ...living(s, 'enemy').sort((a, b) => CLASSES[b.cls].speed - CLASSES[a.cls].speed),
  ];
  let x = 560;
  order.forEach((u, i) => {
    if (i > 0 && u.side === 'enemy' && order[i - 1].side === 'player') {
      text(ctx, '›', x + 2, 76, 20, DIM, 700, 'center'); x += 18;
    }
    const hero = u.side === 'player';
    ctx.globalAlpha = u.acted && s.phase === u.side ? 0.4 : 1;
    ctx.fillStyle = hero ? '#1d545c' : '#5f271f';
    ctx.beginPath(); ctx.arc(x + 17, 68, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = s.selectedId === u.id ? GOLD : hero ? TEAL : RUST;
    ctx.lineWidth = s.selectedId === u.id ? 3 : 1.5; ctx.stroke();
    text(ctx, CLASSES[u.cls].glyph, x + 17, 74, 16, '#fff', 800, 'center');
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x + 3, 88, 28, 5);
    ctx.fillStyle = '#7fc95e'; ctx.fillRect(x + 3, 88, 28 * Math.max(0, u.hp / u.maxHp), 5);
    ctx.globalAlpha = 1;
    x += 42;
  });
}

function statChip(ctx, x, y, label, value) {
  panel(ctx, x, y, 96, 44, '#2e251a');
  text(ctx, label, x + 48, y + 17, 10.5, DIM, 700, 'center');
  text(ctx, value, x + 48, y + 37, 17, INK, 800, 'center');
}

function drawSidebar(ctx, s) {
  const x = SIDEBAR_X, w = 440;
  panel(ctx, x, BOARD_Y, w, 66);
  text(ctx, 'OBJECTIVE', x + 16, BOARD_Y + 24, 11, GOLD, 800);
  wrap(ctx, s.map.objective, x + 16, BOARD_Y + 46, w - 32, 15, INK, 19);

  const sel = selected(s);
  panel(ctx, x, 196, w, 196);
  if (sel) {
    const c = CLASSES[sel.cls];
    text(ctx, sel.name, x + 16, 228, 23, sel.side === 'player' ? TEAL : RUST, 800);
    text(ctx, c.label, x + 16 + ctx.measureText(sel.name).width + 34, 228, 15, DIM, 600);
    // HP bar
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; rr(ctx, x + 16, 240, w - 32, 16, 5); ctx.fill();
    const frac = Math.max(0, sel.hp / sel.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#7fc95e' : frac > 0.25 ? '#e8b64c' : '#e0574a';
    if (frac > 0) { rr(ctx, x + 16, 240, (w - 32) * frac, 16, 5); ctx.fill(); }
    text(ctx, `${sel.hp} / ${sel.maxHp} HP`, x + w / 2, 253, 12.5, '#fff', 800, 'center');
    statChip(ctx, x + 16, 266, 'MOVE', `${c.move}`);
    statChip(ctx, x + 120, 266, 'RANGE', c.range[0] === c.range[1] ? `${c.range[0]}` : `${c.range[0]}–${c.range[1]}`);
    statChip(ctx, x + 224, 266, 'DAMAGE', `${c.dmg}`);
    statChip(ctx, x + 328, 266, 'ARMOUR', `${c.armor}`);
    const status = sel.side !== 'player' ? 'Enemy — click a hero to command'
      : sel.acted ? 'Done for this turn' : sel.moved ? 'Moved · may still act' : 'Ready: move and act, either order';
    text(ctx, status, x + 16, 334, 14, sel.acted ? DIM : GOLD, 700);
    const ab = sel.cooldown > 0 ? `${c.ability} (ready in ${sel.cooldown})` : c.ability;
    text(ctx, `Ability: ${ab}`, x + w - 16, 334, 14, DIM, 600, 'right');
    wrap(ctx, c.blurb, x + 16, 358, w - 32, 13.5, DIM, 18);
  }

  // preview or terrain card
  panel(ctx, x, 404, w, 202, s.preview ? '#33241c' : PANEL);
  if (s.preview) {
    const a = unitById(s, s.preview.attackerId);
    const d = unitById(s, s.preview.defenderId);
    const f = s.preview.forecast;
    text(ctx, 'DAMAGE PREVIEW', x + 16, 430, 11, GOLD, 800);
    text(ctx, `${a.name} → ${d.name}`, x + 16, 458, 20, INK, 800);
    text(ctx, `${f.hit}%`, x + 16, 506, 42, f.hit >= 70 ? '#7fc95e' : f.hit >= 50 ? GOLD : RUST, 800);
    text(ctx, 'to hit', x + 18, 528, 12, DIM, 600);
    text(ctx, `${f.dmg} dmg`, x + 150, 506, 30, INK, 800);
    text(ctx, `crit ${f.crit}% · ${f.critDmg}`, x + 152, 528, 12, DIM, 600);
    text(ctx, f.kills ? 'LETHAL' : `${d.hp} → ${Math.max(0, d.hp - f.dmg)} HP`, x + 300, 506, 20, f.kills ? RUST : DIM, 800);
    let my = 552;
    const modLine = f.mods.slice(1).map((m) => `${m.label} ${m.hit ? `${m.hit > 0 ? '+' : ''}${m.hit}%` : ''}${m.dmg ? ` ${m.dmg > 0 ? '+' : ''}${m.dmg} dmg` : ''}`).join(' · ');
    if (modLine) my = wrap(ctx, modLine, x + 16, my, w - 32, 13, DIM, 17);
    if (s.preview.counter) {
      const cf = s.preview.counter;
      text(ctx, `Counter if it survives: ${cf.hit}% · ${cf.dmg} dmg`, x + 16, my + 2, 13.5, RUST, 700);
      my += 20;
    }
    text(ctx, 'Click the target again (or Enter) to strike · Esc cancels', x + 16, 592, 13, GOLD, 700);
  } else {
    const t = s.hover ?? s.cursor;
    const terr = terrainAt(s, t.x, t.y);
    text(ctx, 'TERRAIN', x + 16, 430, 11, GOLD, 800);
    text(ctx, terr.name, x + 16, 458, 20, INK, 800);
    wrap(ctx, terr.blurb, x + 16, 484, w - 32, 14.5, DIM, 20);
    text(ctx, 'HOW A TURN WORKS', x + 16, 540, 11, GOLD, 800);
    wrap(ctx, 'Teal tiles are movement, red corners are attack range. Click an enemy to preview, click again to strike. Cover, hills and flanking all shift the odds.',
      x + 16, 564, w - 32, 13.5, DIM, 18);
  }

  for (const b of BUTTONS) {
    const disabled = s.phase !== 'player' || s.busy || !!s.overlay ||
      (b.id === 'ability' && (!sel || sel.side !== 'player' || sel.acted || sel.cooldown > 0 || CLASSES[sel.cls].cooldown === 0));
    panel(ctx, b.x, b.y, b.w, b.h, b.primary && !disabled ? '#8a5a1e' : '#2e251a');
    const label = b.id === 'ability' && sel?.side === 'player' ? `${CLASSES[sel.cls].ability} (Q)` : b.label;
    text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 6, 16, disabled ? '#6f6350' : INK, 800, 'center');
  }
}

function drawLog(ctx, s) {
  panel(ctx, 24, 706, COLS * TILE, 78);
  const lines = s.log.slice(-3);
  lines.forEach((line, i) => {
    text(ctx, line, 40, 732 + i * 21, 14.5, i === lines.length - 1 ? INK : DIM, i === lines.length - 1 ? 600 : 400);
  });
  text(ctx, 'Arrows + Enter · Tab next hero · E end turn', SIDEBAR_X, 728, 13.5, DIM, 600);
  text(ctx, 'Q ability · Space wait · R restart · M mute', SIDEBAR_X, 750, 13.5, DIM, 600);
  text(ctx, `Damage dealt ${s.stats.dealt} · taken ${s.stats.taken} · knockouts ${s.stats.kos}`,
    SIDEBAR_X, 772, 13.5, DIM, 600);
}

function drawEffects(ctx, s) {
  for (const sh of s.shots) {
    const t = Math.min(1, sh.t / 0.28);
    const x = tilePx(sh.x1 + (sh.x2 - sh.x1) * t) + 32;
    const y = tilePy(sh.y1 + (sh.y2 - sh.y1) * t) + 26 - Math.sin(t * Math.PI) * 26;
    ctx.strokeStyle = sh.colour; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - (sh.x2 - sh.x1) * 7, y - (sh.y2 - sh.y1) * 7 + 4);
    ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = sh.colour;
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  }
  for (const f of s.floats) {
    const rise = f.t * 46;
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.25);
    text(ctx, f.text, tilePx(f.x) + 32, tilePy(f.y) + 8 - rise, 19, f.colour, 800, 'center');
    ctx.globalAlpha = 1;
  }
}

function drawOverlay(ctx, s) {
  if (s.banner && !s.overlay) {
    const a = Math.min(1, s.banner.t / 0.25, Math.max(0, (1.7 - s.banner.t) / 0.4));
    ctx.globalAlpha = a;
    panel(ctx, 128, 300, 560, 104, 'rgba(30,22,14,0.94)');
    text(ctx, s.banner.text, 408, 352, 38, GOLD, 800, 'center', 'Georgia, serif');
    if (s.banner.sub) text(ctx, s.banner.sub, 408, 382, 16, DIM, 600, 'center');
    ctx.globalAlpha = 1;
  }
  if (!s.overlay) return;
  ctx.fillStyle = 'rgba(12,9,6,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 380, 130, 760, 500, '#241a11');
  const cx = VIEW_W / 2;
  if (s.overlay === 'title') {
    text(ctx, 'EMBER BANNER', cx, 215, 54, GOLD, 800, 'center', 'Georgia, serif');
    text(ctx, 'T A C T I C S', cx, 250, 18, DIM, 700, 'center');
    wrap(ctx, 'The Ash Captain has stolen the Ember Banner. Lead five heroes across three maps — a river ford, a vent-scarred ridge, and the keep itself — and take it back.',
      cx - 320, 292, 640, 16.5, INK, 24);
    const lines = [
      'Click a hero: teal = movement, red corners = attack range.',
      'Click an enemy to preview hit % and damage; click again to strike.',
      'Forest and ruins give cover · hills favour archers · flanking pays.',
      'Q = ability (Shield Wall, Aimed Shot, Ember Nova) · E = end turn.',
      'Noor heals by clicking a wounded ally. Heroes carry wounds between maps.',
    ];
    lines.forEach((l, i) => text(ctx, l, cx, 372 + i * 28, 15.5, DIM, 500, 'center'));
    drawOverlayButton(ctx, 'Begin the campaign');
  } else if (s.overlay === 'mapwin') {
    text(ctx, 'MAP WON', cx, 240, 48, GOLD, 800, 'center', 'Georgia, serif');
    text(ctx, `${s.map.title} is yours. The banner stirs ahead.`, cx, 288, 18, INK, 600, 'center');
    text(ctx, `Turns ${s.turn} · damage dealt ${s.stats.dealt} · taken ${s.stats.taken} · knockouts ${s.stats.kos}`,
      cx, 336, 16, DIM, 600, 'center');
    wrap(ctx, 'Your heroes rest briefly: everyone recovers 6 HP, but wounds carry into the next map. Keep Noor close.',
      cx - 300, 384, 600, 15.5, DIM, 23);
    drawBannerArt(ctx, cx, false);
    drawOverlayButton(ctx, 'March to the next map');
  } else if (s.overlay === 'victory') {
    text(ctx, 'THE BANNER FLIES AGAIN', cx, 240, 44, GOLD, 800, 'center', 'Georgia, serif');
    text(ctx, 'The Ash Captain falls. Ember Banner Tactics — campaign complete.', cx, 292, 18, INK, 600, 'center');
    text(ctx, `Final map: ${s.turn} turns · damage dealt ${s.stats.dealt} · taken ${s.stats.taken} · knockouts ${s.stats.kos}`,
      cx, 340, 16, DIM, 600, 'center');
    const survivors = living(s, 'player').map((u) => `${u.name} ${u.hp} HP`).join(' · ');
    wrap(ctx, `Standing at the end: ${survivors}`, cx - 300, 388, 600, 15.5, DIM, 23);
    drawBannerArt(ctx, cx, false);
    drawOverlayButton(ctx, 'Play the campaign again');
  } else if (s.overlay === 'defeat') {
    text(ctx, 'THE BANNER FALLS', cx, 240, 48, RUST, 800, 'center', 'Georgia, serif');
    text(ctx, 'Your heroes are scattered. The ford, the ridge and the keep remain.', cx, 292, 18, INK, 600, 'center');
    wrap(ctx, 'Try again: hold the bridge, keep archers on hills and out of reach, flank before you strike, and let Noor mend the front line.',
      cx - 300, 340, 600, 15.5, DIM, 23);
    drawBannerArt(ctx, cx, true);
    drawOverlayButton(ctx, 'Retry this map');
  }
}
function drawBannerArt(ctx, cx, fallen) {
  ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx - 70, 545); ctx.lineTo(cx - 70, 425); ctx.stroke();
  ctx.fillStyle = fallen ? '#5a5248' : '#c94f43';
  ctx.beginPath();
  ctx.moveTo(cx - 70, 428);
  ctx.quadraticCurveTo(cx - 10, 414, cx + 78, 434);
  ctx.quadraticCurveTo(cx - 6, 452, cx - 70, 472);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = fallen ? '#8a8074' : GOLD;
  ctx.beginPath(); ctx.arc(cx - 8, 443, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = fallen ? '#5a5248' : '#c94f43';
  ctx.beginPath(); ctx.arc(cx - 8, 443, 6, 0, Math.PI * 2); ctx.fill();
}
function drawOverlayButton(ctx, label) {
  const b = OVERLAY_BUTTON;
  panel(ctx, b.x, b.y, b.w, b.h, '#8a5a1e');
  text(ctx, label, b.x + b.w / 2, b.y + 38, 19, '#fff', 800, 'center');
}

export function drawScene(ctx, s, time) {
  ctx.fillStyle = '#17120d';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // faint ember glow behind the board
  const glow = ctx.createRadialGradient(400, 400, 80, 400, 400, 620);
  glow.addColorStop(0, 'rgba(232,140,60,0.13)');
  glow.addColorStop(1, 'rgba(232,140,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  drawTopBar(ctx, s);
  drawTerrain(ctx, s);
  drawOverlays(ctx, s, time);
  const sorted = [...s.units].filter((u) => u.alive).sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(ctx, s, u, time);
  drawEffects(ctx, s);
  drawSidebar(ctx, s);
  drawLog(ctx, s);
  drawOverlay(ctx, s);
}
