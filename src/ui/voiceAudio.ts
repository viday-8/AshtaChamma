/**
 * Voice notes: recording (microphone → a small compressed clip) and playing (one clip at a time).
 *
 * Kept light on purpose:
 *  - the microphone is only open while the button is held; every track is stopped right after, so the
 *    browser's "recording" light goes out and the audio hardware is released;
 *  - the level meter's AudioContext is created for the recording and closed straight after;
 *  - the clip is speech-quality (24 kbit/s mono), so 10 seconds is about 30 KB;
 *  - playback uses one shared audio element, and every Blob URL is revoked when its bubble goes away.
 */
import { VOICE_BITRATE, VOICE_MAX_MS, VOICE_MIN_MS, type VoiceNote } from '../net/chat';
import { notify } from './toastBus';
import { t } from '../i18n';
import { isSoundEnabled, play } from './sound';
import { enqueueAudio } from './audioQueue';

/** The best clip type this browser can record. mp4/AAC first (plays on every phone, tablet and computer), then WebM/Opus (Firefox). A type with an explicit codec string is avoided: some Chromium builds say yes to it and then record nothing. */
const TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];

export function pickRecorderType(isSupported: (type: string) => boolean = (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)): string | null {
  return TYPES.find((t) => isSupported(t)) ?? null;
}

/** True when this browser can record: a microphone API, a recorder, and a secure page (https or localhost). */
export function voiceSupported(): boolean {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return false;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') return false;
  return window.isSecureContext !== false && pickRecorderType() !== null;
}

export type VoiceProblem = 'blocked' | 'nomic' | 'insecure' | 'busy' | 'failed';

export function problemOf(error: unknown): VoiceProblem {
  const name = (error as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'blocked';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'nomic';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return 'failed';
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(r.error);
    r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(',') + 1));
    r.readAsDataURL(blob);
  });
}

export function base64ToBlob(data: string, mime: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export interface RecorderHooks {
  /** Loudness 0..1, about 20 times a second, for the level bars. */
  onLevel?: (level: number) => void;
  /** The 10 second limit was reached: the clip stops by itself. */
  onLimit?: () => void;
}

/** One recording. start() opens the microphone; finish() or cancel() always closes it again. */
export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private ctx: AudioContext | null = null;
  private raf = 0;
  private limit: ReturnType<typeof setTimeout> | null = null;
  private t0 = 0;
  private aborted = false;
  private done = false;
  private type = '';

  constructor(private hooks: RecorderHooks = {}) {}

  async start(): Promise<void> {
    const type = pickRecorderType();
    if (!type) throw Object.assign(new Error('unsupported'), { name: 'NotSupportedError' });
    this.type = type;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    // The person let go (or the screen changed) while the permission box was open: close it again at once.
    if (this.aborted) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    const rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: VOICE_BITRATE });
    rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) this.chunks.push(e.data); };
    this.rec = rec;
    rec.start();
    this.t0 = performance.now();
    this.limit = setTimeout(() => this.hooks.onLimit?.(), VOICE_MAX_MS);
    this.meter(stream);
  }

  /** Level bars. A failure here only means no bars: the recording itself carries on. */
  private meter(stream: MediaStream): void {
    const onLevel = this.hooks.onLevel;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!onLevel || !AC) return;
    try {
      const ctx = new AC();
      void ctx.resume?.();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      this.ctx = ctx;
      const buf = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (now: number) => {
        this.raf = requestAnimationFrame(tick);
        if (now - last < 50) return; // about 20 updates a second is plenty
        last = now;
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        onLevel(Math.min(1, Math.sqrt(sum / buf.length) * 3.2));
      };
      this.raf = requestAnimationFrame(tick);
    } catch { /* no bars */ }
  }

  elapsed(): number {
    return this.t0 ? performance.now() - this.t0 : 0;
  }

  /** Releases the microphone, the meter and the timers. Safe to call any number of times. */
  private release(): void {
    if (this.limit) clearTimeout(this.limit);
    this.limit = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.ctx) { void this.ctx.close().catch(() => {}); this.ctx = null; }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  /** Throws the recording away. */
  cancel(): void {
    this.aborted = true;
    this.done = true;
    const rec = this.rec;
    this.rec = null;
    if (rec && rec.state !== 'inactive') { rec.ondataavailable = null; try { rec.stop(); } catch { /* already stopped */ } }
    this.chunks = [];
    this.release();
  }

  /** Stops and returns the clip, or null when it was too short (or nothing was recorded). */
  async finish(): Promise<VoiceNote | null> {
    if (this.done) return null;
    this.done = true;
    this.aborted = true;
    const ms = Math.min(this.elapsed(), VOICE_MAX_MS);
    const rec = this.rec;
    this.rec = null;
    if (!rec) { this.release(); return null; }
    const stopped = new Promise<void>((resolve) => {
      if (rec.state === 'inactive') return resolve();
      rec.onstop = () => resolve();
      // Hand over the last bit of sound still held by the recorder before stopping, so the end of the note is not lost.
      try { if (rec.state === 'recording') rec.requestData(); } catch { /* the stop below still returns what there is */ }
      try { rec.stop(); } catch { resolve(); }
    });
    await Promise.race([stopped, new Promise<void>((r) => setTimeout(r, 3000))]); // never wait forever for a recorder that has stalled
    this.release();
    if (ms < VOICE_MIN_MS || this.chunks.length === 0) return null;
    const blob = new Blob(this.chunks, { type: this.type.split(';')[0] });
    this.chunks = [];
    return { mime: this.type, ms: Math.round(ms), data: await blobToBase64(blob) };
  }
}

/* ───────────── Playback: one voice at a time (shared with voice reactions) ───────────── */

export interface PlayState { id: string | null; playing: boolean; /** 0..1 of the current clip */ progress: number }

/** A tiny silent clip: played once from a tap so the browser lets later voice notes start by themselves (iPhones insist on it). */
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=';
/** The little chime before an incoming note, so it cannot be mistaken for a reaction clip. */
const CHIME_MS = 280;
const FADE_MS = 500;

let audio: HTMLAudioElement | null = null;
let state: PlayState = { id: null, playing: false, progress: 0 };
let durationMs = 0;
let unlocked = false;
/** The address of the note that is playing now: an event from any other clip on the shared element (the silent unlock clip, an earlier note) must not end it. */
let playingUrl: string | null = null;
/** Notes that must free their audio address once they have finished (the bubble may be gone long before). */
const revokeAfter = new Map<string, string>();
const isCurrent = (el: HTMLAudioElement) => !!playingUrl && el.src === playingUrl;
/** The note's real length once the browser knows it (ms), otherwise null. */
const realMs = (el: HTMLAudioElement): number | null => (Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 : null);
/** Tells the line that the note now playing is over, so the next voice can start. */
let lineDone: (() => void) | null = null;
const endCallbacks = new Map<string, (ok: boolean) => void>();
const lineHandles = new Map<string, { cancel: () => void }>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function element(): HTMLAudioElement {
  if (audio) return audio;
  const el = new Audio();
  el.preload = 'auto';
  el.addEventListener('timeupdate', () => {
    if (!durationMs || !state.id || !isCurrent(el)) return;
    // The note plays to its real end: the browser's own length wins over the length the sender wrote down, which only
    // sets the bars when the real one is not known. Nothing is cut short; only a clip running far past 10 seconds is stopped.
    const length = realMs(el) ?? Math.min(durationMs, VOICE_MAX_MS);
    const at = el.currentTime * 1000;
    state = { ...state, progress: Math.min(1, at / length) };
    emit();
    const left = length - at;
    if (left < FADE_MS && realMs(el) !== null) el.volume = Math.max(0.15, left / FADE_MS);
    if (at >= VOICE_MAX_MS + 1500) { el.pause(); finish(true); }
  });
  // A late event from a clip that is already over must not end the note now playing.
  el.addEventListener('ended', () => { if (state.id && isCurrent(el)) finish(true); });
  el.addEventListener('error', () => {
    if (!state.id || !isCurrent(el)) return;
    // A clip in a format this browser cannot decode (an old phone, or a browser without AAC): say so.
    if (state.id) notify(t('This device cannot play this voice message.'), 'error');
    finish(false);
  });
  audio = el;
  return el;
}

/** The note playing has ended (ok) or failed. Its bubble hears about it, then the next voice in line may start. */
function finish(ok: boolean): void {
  const id = state.id;
  state = { id: null, playing: false, progress: 0 };
  playingUrl = null;
  // Nothing is kept once a note has played: the audio element lets go of it at once.
  if (id && audio) { audio.removeAttribute('src'); audio.load(); }
  emit();
  if (id) {
    const done = endCallbacks.get(id);
    endCallbacks.delete(id);
    lineHandles.delete(id);
    done?.(ok);
    freeAddress(id);
  }
  const next = lineDone;
  lineDone = null;
  next?.();
}

function freeAddress(id: string): void {
  const url = revokeAfter.get(id);
  if (url) { revokeAfter.delete(id); URL.revokeObjectURL(url); }
}

function begin(id: string, url: string, ms: number): void {
  const el = element();
  el.src = url;
  playingUrl = el.src;
  durationMs = ms;
  el.volume = 1;
  state = { id, playing: true, progress: 0 };
  emit();
  void el.play().catch(() => finish(false));
}

export const voicePlayer = {
  subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  snapshot: (): PlayState => state,
  canPlay(mime: string): boolean {
    if (typeof Audio === 'undefined') return false;
    try { return new Audio().canPlayType(mime) !== ''; } catch { return false; }
  },
  /** Called from a tap or key press (any one): lets later notes start by themselves. */
  unlock(): void {
    if (unlocked || typeof Audio === 'undefined' || state.id) return;
    unlocked = true;
    const el = element();
    el.src = SILENCE;
    void el.play().then(() => { if (!state.id) { el.pause(); el.removeAttribute('src'); el.load(); } }).catch(() => { unlocked = false; });
  },
  /**
   * An incoming note. It waits for any voice that is playing (a reaction clip or another note) and never cuts it off;
   * then a chime, then it plays by itself and cannot be paused. `onEnd(ok)` hears how it went. Silent when Sound is off.
   */
  autoplay(id: string, url: string, ms: number, onEnd: (ok: boolean) => void): void {
    if (!isSoundEnabled()) { onEnd(false); return; }
    endCallbacks.set(id, onEnd);
    revokeAfter.set(id, url);
    const handle = enqueueAudio(
      (done) => {
        lineDone = done;
        play('voicenote');
        const chime = setTimeout(() => begin(id, url, ms), CHIME_MS);
        return () => {
          clearTimeout(chime);
          if (state.id === id && audio) {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
            state = { id: null, playing: false, progress: 0 };
            playingUrl = null;
            emit();
          }
          freeAddress(id);
          lineDone = null;
        };
      },
      Math.min(ms, VOICE_MAX_MS) + 4000,
      // Pushed out of a long line: it simply does not play.
      () => { endCallbacks.delete(id); lineHandles.delete(id); freeAddress(id); onEnd(false); },
    );
    lineHandles.set(id, handle);
  },
  /**
   * This note's bubble is going away. A note still waiting in the line is taken out of it. A note that is already
   * playing is left to finish (the bubble disappearing must never cut the voice), and frees its address when it ends.
   */
  release(id: string): void {
    if (state.id === id) { endCallbacks.delete(id); lineHandles.delete(id); return; }
    endCallbacks.delete(id);
    const handle = lineHandles.get(id);
    lineHandles.delete(id);
    handle?.cancel();
    freeAddress(id);
  },
};
