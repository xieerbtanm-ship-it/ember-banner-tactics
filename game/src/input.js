// Translates raw mouse and keyboard events into game intents:
// onTile(x, y) for board clicks, onHover for the tile under the mouse,
// onButton(id) for sidebar/overlay buttons, onKey(action) for keys.
// Coordinates are converted from CSS pixels to the 1280x800 stage.

import { TILE, BOARD_X, BOARD_Y, COLS, ROWS, VIEW_W, VIEW_H } from './config.js';
import { BUTTONS, OVERLAY_BUTTON } from './render.js';

function stagePos(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

export function attachInput(canvas, handlers) {
  canvas.addEventListener('mousemove', (e) => {
    const p = stagePos(canvas, e);
    const tx = Math.floor((p.x - BOARD_X) / TILE);
    const ty = Math.floor((p.y - BOARD_Y) / TILE);
    handlers.onHover(tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS ? { x: tx, y: ty } : null);
  });
  canvas.addEventListener('click', (e) => {
    const p = stagePos(canvas, e);
    if (handlers.overlayOpen()) {
      if (inside(p, OVERLAY_BUTTON)) handlers.onButton('overlay');
      return;
    }
    for (const b of BUTTONS) if (inside(p, b)) { handlers.onButton(b.id); return; }
    const tx = Math.floor((p.x - BOARD_X) / TILE);
    const ty = Math.floor((p.y - BOARD_Y) / TILE);
    if (tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS) handlers.onTile(tx, ty);
  });

  const keyActions = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', s: 'down', a: 'left', d: 'right',
    Enter: 'confirm', ' ': 'wait', Tab: 'next', Escape: 'cancel',
    e: 'end', E: 'end', q: 'ability', Q: 'ability',
    r: 'restart', R: 'restart', m: 'mute', M: 'mute',
  };
  window.addEventListener('keydown', (e) => {
    const action = keyActions[e.key];
    if (!action) return;
    e.preventDefault();
    handlers.onKey(action);
  });
}
