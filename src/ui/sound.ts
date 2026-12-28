/**
 * Game sounds and haptics, made with the browser's own audio (no sound files, no dependencies).
 * Every sound is short, soft and synthesised: seeds clattering, chalk taps, chimes. Nothing plays until
 * the player has touched the page once (browsers require it), and everything respects the Sound and
 * Vibration switches in Settings.
 */

import { ALL_CLIP_IDS, FADE_OUT_MS, clipFade, clipGain, clipUrl } from '../audio/clips';
import { customClipUrl, getCatalog } from '../catalog/catalogStore';
import { CUSTOM_ID } from '../net/catalogTypes';
import { enqueueAudio } from './audioQueue';

export type SoundName =
  | 'seeds'
  | 'power'
  | 'step'
  | 'kill'
  | 'revenge'
  | 'doublekill'
  | 'triplekill'
  | 'achievement'
  | 'centre'
  | 'turn'
  | 'nomove'
  | 'win'
  | 'pop'
  | 'whoosh'
  | 'boom'
  | 'tap'
  | 'voicenote';

let soundOn = true;
let vibrateOn = true;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let unlockBound = false;

const soundListeners = new Set<() => void>();
/** Hears about the Sound switch being turned on or off. Returns the way to stop listening. */
export function onSoundChange(cb: () => void): () => void {
  soundListeners.add(cb);
  return () => soundListeners.delete(cb);
}
const soundChanged = () => soundListeners.forEach((l) => l());

export function setSoundEnabled(on: boolean): void {
  soundOn = on;
  soundChanged();
}
export function setVibrationEnabled(on: boolean): void {
  vibrateOn = on;
}
/** Applies the saved Sound and Vibration switches. */
export function applyFeedbackSettings(settings: { sound?: boolean; vibration?: boolean }): void {
  soundOn = settings.sound !== false;
  vibrateOn = settings.vibration !== false;
  soundChanged();
}
export function isSoundEnabled(): boolean {
  return soundOn;
}

type AudioCtor = typeof AudioContext;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (ctx && ctx.state !== 'closed') return ctx;
  ctx = null;
  master = null;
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
  // A long game can leave the audio engine asleep ("suspended", or "interrupted" on iPhones): wake it on any touch,
  // and when the player comes back to the tab.
  const wake = () => {
    const c = audio();
    if (c && c.state !== 'running') void c.resume().catch(() => {});
  };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, wake, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wake();
  });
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

/** One game-style hit: a falling thump, a crack of noise, and a short zap. `pitch` and `loud` scale it. */
function fragHit(c: AudioContext, t: number, pitch: number, loud: number): void {
  tone(c, t, 240 * pitch, 0.22, 'sine', 0.5 * loud, 55 * pitch);
  noise(c, t, 0.1, 0.42 * loud, 2800, 1.2, 600);
  tone(c, t, 1100 * pitch, 0.1, 'square', 0.1 * loud, 280 * pitch);
}

const recipes: Record<SoundName, (c: AudioContext, t: number) => void> = {
  // A voice message is coming: two soft rising bell notes (different from the reaction clips, which start with no chime).
  voicenote(c, t) {
    tone(c, t, 880, 0.16, 'sine', 0.2);
    tone(c, t + 0.1, 1320, 0.2, 'sine', 0.2);
  },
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
  // A kill: a punchy game "frag" hit: a thump, a crack and a quick zap.
  kill(c, t) {
    fragHit(c, t, 1, 1);
    tone(c, t + 0.08, 660, 0.14, 'triangle', 0.07, 330);
  },
  // A double kill: two hits in a row, the second one higher, with a bright ring.
  doublekill(c, t) {
    fragHit(c, t, 1, 0.9);
    fragHit(c, t + 0.14, 1.25, 1);
    tone(c, t + 0.14, 1320, 0.35, 'sine', 0.1);
  },
  // A triple kill (or more): three rising hits and a sparkling run of notes.
  triplekill(c, t) {
    fragHit(c, t, 1, 0.85);
    fragHit(c, t + 0.12, 1.2, 0.95);
    fragHit(c, t + 0.24, 1.5, 1.05);
    [1047, 1319, 1568].forEach((f, i) => tone(c, t + 0.26 + i * 0.09, f, 0.3, 'triangle', 0.12));
  },
  // A revenge kill: a heavy boom, a rising blade sweep, and a final big hit.
  revenge(c, t) {
    tone(c, t, 130, 0.6, 'sine', 0.7, 32);
    noise(c, t, 0.35, 0.5, 900, 0.8, 120);
    tone(c, t + 0.08, 180, 0.32, 'sawtooth', 0.09, 900);
    fragHit(c, t + 0.4, 0.8, 1.2);
    tone(c, t + 0.4, 392, 0.4, 'square', 0.06);
    tone(c, t + 0.4, 587, 0.4, 'square', 0.05);
  },
  // The very first coin to the centre of the game: a rising level-up fanfare with a bell on top.
  achievement(c, t) {
    [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]].forEach(([f, d]) => {
      tone(c, t + d, f, 0.3, 'triangle', 0.22);
      tone(c, t + d, f / 2, 0.3, 'sine', 0.1);
    });
    tone(c, t + 0.45, 1568, 0.9, 'sine', 0.18);
    tone(c, t + 0.45, 3136, 0.5, 'sine', 0.04);
    noise(c, t + 0.45, 0.25, 0.1, 6000, 1.5);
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
  doublekill: [70, 30, 70, 30, 120],
  triplekill: [70, 30, 70, 30, 70, 30, 160],
  revenge: [70, 40, 120, 60, 200],
  achievement: [30, 40, 30, 40, 90],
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

/* ───────── Voice clips (recorded sounds) ───────── */

const preloaded = new Map<string, HTMLAudioElement>();
let speaking: { el: HTMLAudioElement; level: GainNode | null; cleanup?: () => void; onStop?: () => void } | null = null;

/** Ends the clip that is playing with a short fade out (the next clip starts at once, so they overlap for a moment). */
function stopSpeaking(): void {
  const old = speaking;
  speaking = null;
  if (!old) return;
  old.onStop?.();
  if (old.level && ctx) {
    const now = ctx.currentTime;
    old.level.gain.cancelScheduledValues(now);
    old.level.gain.setValueAtTime(old.level.gain.value, now);
    old.level.gain.linearRampToValueAtTime(0, now + 0.25);
    setTimeout(() => {
      old.el.pause();
      old.cleanup?.();
    }, 280);
  } else {
    old.el.pause();
    old.cleanup?.();
  }
}

/** Starts fetching every clip, so one plays the moment it is needed (called when a game opens). */
export function preloadClips(): void {
  if (typeof Audio === 'undefined') return;
  for (const id of ALL_CLIP_IDS) {
    const url = clipUrl(id);
    if (!url || preloaded.has(url)) continue;
    try {
      const el = new Audio(url);
      el.preload = 'auto';
      preloaded.set(url, el);
    } catch {
      /* a clip that cannot load is just a silent clip */
    }
  }
}

export interface ClipPlaybackEdits {
  trimStart?: number;
  trimEnd?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  volume?: number;
  /** Preview-only playback position in seconds, or null when playback stops. */
  onPlayhead?: (time: number | null) => void;
}

/** Where a clip is, its playback level and edits: a built-in clip, or one the admin uploaded. */
function resolveClip(id: string): { url: string; gain: number; volume: number; fade: { in: number; out: number }; trimStart: number; trimEnd?: number; duration?: number } | null {
  const built = clipUrl(id);
  if (built) {
    const item = getCatalog().find((i) => i.kind === 'voice' && i.id === id);
    return { url: built, gain: clipGain(id), volume: item?.volume ?? 1, fade: { in: item?.fadeInMs ?? clipFade(id).in, out: item?.fadeOutMs ?? clipFade(id).out }, trimStart: item?.trimStart ?? 0, trimEnd: item?.trimEnd, duration: item?.duration };
  }
  if (!CUSTOM_ID.test(id)) return null;
  const item = getCatalog().find((i) => i.kind === 'voice' && i.id === id);
  return {
    url: customClipUrl(id),
    gain: item?.gain ?? 1,
    volume: item?.volume ?? 1,
    fade: { in: item?.fadeInMs ?? 10, out: item?.fadeOutMs ?? FADE_OUT_MS },
    trimStart: item?.trimStart ?? 0,
    trimEnd: item?.trimEnd,
    duration: item?.duration,
  };
}

/**
 * Plays a voice clip. `pan` places it left (-1) or right (1) of the middle, so it seems to come from the player
 * who sent it. One voice at a time, shared with voice messages: a new clip waits until the one playing has finished
 * (it never cuts it off). The admin's preview (`now`) is the exception: it plays at once. Silent when Sound is off.
 */
export function playClip(id: string, pan = 0, edits?: ClipPlaybackEdits, when: 'queue' | 'now' = 'queue', onStart?: () => void): void {
  // `onStart` is told the moment the sound begins (at once when nothing is playing, later when it waits its turn), so a GIF can
  // stay still until then. When there will be no sound at all (Sound off, or the clip is gone), it is told at once.
  if (!soundOn || typeof Audio === 'undefined' || import.meta.env.MODE === 'test' || !resolveClip(id)) { onStart?.(); return; }
  if (when === 'now') {
    stopSpeaking();
    onStart?.();
    startClip(id, pan, edits, () => {});
    return;
  }
  enqueueAudio((done) => {
    onStart?.();
    startClip(id, pan, edits, done);
    return stopSpeaking;
  }, 20000, onStart);
}

/** Starts one clip right now. `onDone` is called once, when it has ended or could not play. */
function startClip(id: string, pan: number, edits: ClipPlaybackEdits | undefined, onDone: () => void): void {
  const clip = resolveClip(id);
  if (!clip) { onDone(); return; }
  const url = clip.url;
  try {
    const base = preloaded.get(url);
    const el = base ? (base.cloneNode(true) as HTMLAudioElement) : new Audio(url);
    let levelNode: GainNode | null = null;
    let graphCleanup = () => {};
    let cleaned = false;
    let progressFrame = 0;
    let stopNotified = false;
    const notifyStop = () => {
      if (stopNotified) return;
      stopNotified = true;
      edits?.onPlayhead?.(null);
    };
    const reportPosition = () => {
      if (stopNotified || el.paused || el.ended) return;
      edits?.onPlayhead?.(el.currentTime);
      progressFrame = requestAnimationFrame(reportPosition);
    };
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      onDone();
      if (progressFrame) cancelAnimationFrame(progressFrame);
      notifyStop();
      graphCleanup();
      // Let go of the audio element. Without this every clip played leaves a media element and its decoder behind,
      // and after a long game the browser runs out of them and clips stop playing.
      try {
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        /* nothing to release */
      }
    };
    const startAt = Math.max(0, edits?.trimStart ?? clip.trimStart);
    const requestedEnd = edits?.trimEnd ?? clip.trimEnd;
    const fadeInMs = Math.max(0, edits?.fadeInMs ?? clip.fade.in);
    const fadeOutMs = Math.max(0, edits?.fadeOutMs ?? clip.fade.out);
    const playbackGain = clip.gain * (edits?.volume ?? clip.volume);
    const c = audio();
    let source: MediaElementAudioSourceNode | null = null;
    let panner: StereoPannerNode | null = null;
    let limiter: DynamicsCompressorNode | null = null;
    if (c && master && typeof c.createStereoPanner === 'function') {
      if (c.state !== 'running') void c.resume().catch(() => {});
      source = c.createMediaElementSource(el);
      panner = c.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      // The master volume is kept low for the synthesised sounds (x0.55), so recordings are lifted by 1.8 (about 1 in all),
      // then set to their own level so every clip is equally loud (see clips.ts).
      const level = c.createGain();
      level.gain.value = 0;
      levelNode = level;
      limiter = c.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.knee.value = 4;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.15;
      source.connect(panner).connect(level).connect(limiter).connect(master);
      graphCleanup = () => {
        source?.disconnect();
        panner?.disconnect();
        level.disconnect();
        limiter?.disconnect();
      };
    } else {
      el.volume = 0;
    }
    speaking = { el, level: levelNode, cleanup, onStop: notifyStop };

    let started = false;
    const begin = () => {
      if (started) return;
      started = true;
      const mediaEnd = Number.isFinite(el.duration) ? Math.min(requestedEnd ?? el.duration, el.duration) : requestedEnd ?? clip.duration ?? Number.POSITIVE_INFINITY;
      if (mediaEnd <= startAt) {
        cleanup();
        return;
      }
      el.currentTime = Math.min(startAt, Math.max(0, mediaEnd - 0.01));
      const endPlayback = () => {
        if (el.currentTime + 0.015 < mediaEnd) {
          if (!levelNode) {
            const elapsed = Math.max(0, el.currentTime - startAt);
            const remaining = Math.max(0, mediaEnd - el.currentTime);
            let multiplier = 1;
            if (fadeInMs > 0) multiplier = Math.min(multiplier, elapsed / (fadeInMs / 1000));
            if (fadeOutMs > 0) multiplier = Math.min(multiplier, remaining / (fadeOutMs / 1000));
            el.volume = Math.min(1, playbackGain) * Math.max(0, multiplier);
          }
          return;
        }
        el.pause();
        if (speaking?.el === el) speaking = null;
        cleanup();
      };
      el.addEventListener('timeupdate', endPlayback);
      el.addEventListener('ended', () => {
        if (speaking?.el === el) speaking = null;
        cleanup();
      }, { once: true });
      el.addEventListener('playing', () => {
        edits?.onPlayhead?.(el.currentTime);
        if (progressFrame) cancelAnimationFrame(progressFrame);
        progressFrame = requestAnimationFrame(reportPosition);
        const remaining = Math.max(0, mediaEnd - el.currentTime);
        if (levelNode && c) {
          const now = c.currentTime;
          const inSeconds = Math.min(fadeInMs / 1000, remaining / 2);
          const outSeconds = Math.min(fadeOutMs / 1000, remaining / 2);
          const target = 1.8 * playbackGain;
          levelNode.gain.cancelScheduledValues(now);
          levelNode.gain.setValueAtTime(0, now);
          if (inSeconds > 0) levelNode.gain.linearRampToValueAtTime(target, now + inSeconds);
          else levelNode.gain.setValueAtTime(target, now);
          if (outSeconds > 0) {
            const outStart = now + remaining - outSeconds;
            levelNode.gain.setValueAtTime(target, outStart);
            levelNode.gain.linearRampToValueAtTime(0, now + remaining);
          }
        } else {
          el.volume = fadeInMs > 0 ? 0 : Math.min(1, playbackGain);
        }
      }, { once: true });
      const result = el.play();
      if (result && typeof result.catch === 'function') result.catch(() => {
        if (speaking?.el === el) speaking = null;
        cleanup();
      });
    };

    if (el.readyState >= 1) begin();
    else el.addEventListener('loadedmetadata', begin, { once: true });
  } catch {
    /* a sound must never break the game */
    onDone();
  }
}
