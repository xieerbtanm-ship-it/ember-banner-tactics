// Synthesised WebAudio effects — no audio files. A soft pluck for UI,
// a thock for melee, a whistle for arrows, a low boom for the nova.

let ctx = null;
let muted = false;

export function toggleMute() { muted = !muted; return muted; }
export const isMuted = () => muted;

function tone(freq, dur, type = 'sine', gain = 0.08, slideTo = null, delay = 0) {
  if (muted) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  } catch { /* audio is decoration; never break the game for it */ }
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.05),
  step: () => tone(220, 0.05, 'triangle', 0.03),
  melee: () => { tone(160, 0.14, 'square', 0.07, 70); tone(90, 0.18, 'sine', 0.1, 50); },
  arrow: () => tone(1400, 0.16, 'sine', 0.045, 500),
  magic: () => { tone(880, 0.25, 'sawtooth', 0.04, 220); tone(1320, 0.2, 'sine', 0.04, 660, 0.03); },
  nova: () => { tone(120, 0.45, 'sawtooth', 0.1, 40); tone(600, 0.3, 'triangle', 0.06, 150); },
  miss: () => tone(500, 0.12, 'sine', 0.04, 900),
  heal: () => { tone(523, 0.14, 'sine', 0.06); tone(784, 0.2, 'sine', 0.06, null, 0.1); },
  ko: () => tone(300, 0.4, 'triangle', 0.09, 60),
  turn: () => { tone(392, 0.12, 'triangle', 0.06); tone(587, 0.16, 'triangle', 0.06, null, 0.1); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.07, null, i * 0.13)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.32, 'triangle', 0.07, null, i * 0.15)),
};
