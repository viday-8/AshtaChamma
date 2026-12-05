/**
 * Game sounds and haptics, made with the browser's own audio (no sound files, no dependencies).
 * Every sound is short, soft and synthesised: seeds clattering, chalk taps, chimes. Nothing plays until
 * the player has touched the page once (browsers require it), and everything respects the Sound and
 * Vibration switches in Settings.
 */

export type SoundName =
  | 'seeds'
  | 'power'
  | 'step'
  | 'kill'
  | 'centre'
  | 'turn'
  | 'nomove'
  | 'win'
  | 'pop'
  | 'whoosh'
  | 'boom'
  | 'tap';

let soundOn = true;
let vibrateOn = true;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let unlockBound = false;

export function setSoundEnabled(on: boolean): void {
  soundOn = on;
}
export function setVibrationEnabled(on: boolean): void {
  vibrateOn = on;
}
/** Applies the saved Sound and Vibration switches. */
export function applyFeedbackSettings(settings: { sound?: boolean; vibration?: boolean }): void {
  soundOn = settings.sound !== false;
  vibrateOn = settings.vibration !== false;
}
export function isSoundEnabled(): boolean {
  return soundOn;
}

type AudioCtor = typeof AudioContext;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (ctx) return ctx;
  const Ctor: AudioCtor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Browsers only start audio after a touch or key press: wake it up on the first one. */
export function bindAudioUnlock(): void {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;
  const wake = () => {
    const c = audio();
    if (c && c.state === 'suspended') void c.resume();
  };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, wake, { passive: true });
}

function tone(c: AudioContext, at: number, freq: number, dur: number, type: OscillatorType, gain: number, slideTo?: number): void {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(master!);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

function noise(c: AudioContext, at: number, dur: number, gain: number, freq: number, q = 1.2, sweepTo?: number): void {
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, at);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, at + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filter).connect(g).connect(master!);
  src.start(at);
}

const recipes: Record<SoundName, (c: AudioContext, t: number) => void> = {
  // Seeds clattering on the ground: a scatter of dry clicks and a few hollow knocks.
  seeds(c, t) {
    for (let i = 0; i < 9; i++) {
      const at = t + i * 0.045 + Math.random() * 0.03;
      noise(c, at, 0.05, 0.35 - i * 0.02, 2200 + Math.random() * 1800, 2.2);
      if (i % 3 === 0) tone(c, at, 260 + Math.random() * 160, 0.07, 'triangle', 0.12, 160);
    }
  },
  // A power number: a bright rising arpeggio.
  power(c, t) {
    [523, 659, 784, 1047].forEach((f, i) => tone(c, t + i * 0.07, f, 0.28, 'triangle', 0.22));
  },
  // One step of a coin: a soft chalk tap.
  step(c, t) {
    noise(c, t, 0.035, 0.16, 3200 + Math.random() * 600, 1.5);
    tone(c, t, 420 + Math.random() * 60, 0.05, 'sine', 0.07, 300);
  },
  // A kill: a heavy thump and a sad slide.
  kill(c, t) {
    tone(c, t, 180, 0.28, 'sine', 0.5, 45);
    noise(c, t, 0.18, 0.4, 900, 0.8, 180);
    tone(c, t + 0.12, 392, 0.3, 'sawtooth', 0.08, 196);
  },
  // A coin reaches the centre: bell chimes.
  centre(c, t) {
    [784, 988, 1175, 1568].forEach((f, i) => {
      tone(c, t + i * 0.1, f, 0.9, 'sine', 0.2);
      tone(c, t + i * 0.1, f * 2.01, 0.5, 'sine', 0.05);
    });
  },
  // Your turn: two friendly notes.
  turn(c, t) {
    tone(c, t, 659, 0.14, 'sine', 0.16);
    tone(c, t + 0.1, 880, 0.2, 'sine', 0.16);
  },
  // A throw with no move: a low double blip.
  nomove(c, t) {
    tone(c, t, 220, 0.1, 'square', 0.07);
    tone(c, t + 0.13, 185, 0.16, 'square', 0.07);
  },
  // The game is won: a short fanfare.
  win(c, t) {
    const notes: [number, number][] = [[523, 0], [523, 0.14], [523, 0.28], [659, 0.42], [784, 0.62], [659, 0.82], [784, 0.98], [1047, 1.2]];
    notes.forEach(([f, d]) => {
      tone(c, t + d, f, 0.34, 'triangle', 0.24);
      tone(c, t + d, f / 2, 0.34, 'sine', 0.12);
    });
  },
  // A reaction arrives: a little pop.
  pop(c, t) {
    tone(c, t, 520, 0.09, 'sine', 0.2, 980);
  },
  // An attack in flight and its landing.
  whoosh(c, t) {
    noise(c, t, 0.5, 0.3, 500, 0.9, 3200);
  },
  boom(c, t) {
    tone(c, t, 140, 0.4, 'sine', 0.55, 40);
    noise(c, t, 0.3, 0.45, 1400, 0.7, 200);
  },
  tap(c, t) {
    tone(c, t, 700, 0.05, 'sine', 0.1, 520);
  },
};

const buzz: Partial<Record<SoundName, number | number[]>> = {
  seeds: [14, 40, 10, 30, 8],
  power: [20, 30, 20, 30, 40],
  kill: [70, 40, 120],
  centre: [30, 40, 30, 40, 90],
  turn: 22,
  win: [40, 60, 40, 60, 160],
  boom: [60, 30, 90],
};

/** Plays a sound after an optional delay (seconds). Silent when sound is off or audio is unavailable. */
export function play(name: SoundName, delaySeconds = 0): void {
  if (vibrateOn && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const pattern = buzz[name];
    if (pattern !== undefined) {
      if (delaySeconds > 0) setTimeout(() => navigator.vibrate(pattern), delaySeconds * 1000);
      else navigator.vibrate(pattern);
    }
  }
  if (!soundOn) return;
  const c = audio();
  if (!c) return;
  if (c.state === 'suspended') void c.resume();
  try {
    recipes[name](c, c.currentTime + 0.01 + delaySeconds);
  } catch {
    /* a sound must never break the game */
  }
}
