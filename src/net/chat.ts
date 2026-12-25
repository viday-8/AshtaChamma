/** Chat in online games. Messages are not stored: each one is shown for a while, then gone. */

export const CHAT_MAX_LENGTH = 120;
/** How long a chat bubble stays on screen before it fades out (ms). */
export const CHAT_SHOW_MS = 10000;

/** A message as the room sends it to every player. */
export interface ChatEvent {
  seat: number;
  name: string;
  text: string;
  /** A voice note instead of text (then `text` is empty). */
  voice?: VoiceNote;
}

/** A short spoken message. Like text chat it is only relayed, never stored. */
export interface VoiceNote {
  /** Audio type as the recorder made it, for example "audio/mp4" or "audio/webm;codecs=opus". */
  mime: string;
  /** Length in milliseconds. */
  ms: number;
  /** The audio itself, base64. */
  data: string;
}

/** A voice note is at most this long (ms). */
export const VOICE_MAX_MS = 10_000;
/** Shortest note worth sending (ms): a quick tap is thrown away, as in Snapchat. */
export const VOICE_MIN_MS = 500;
/** The recorder is asked for this many bits a second: speech stays clear and 10 s is about 30 KB. */
export const VOICE_BITRATE = 24_000;
/** Largest base64 text the room accepts (about 72 KB of audio). */
export const VOICE_MAX_B64 = 96_000;
/** Audio types the room relays. */
const VOICE_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/aac', 'audio/mpeg'];

/** Checks a voice note from a browser: a known audio type, a length of at most 10 s (plus a little slack), and plain base64 of a sensible size. Returns the cleaned note or null. */
export function cleanVoice(raw: unknown): VoiceNote | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  const mime = typeof v.mime === 'string' ? v.mime.trim().slice(0, 60) : '';
  const data = typeof v.data === 'string' ? v.data : '';
  const ms = Math.round(Number(v.ms));
  if (!VOICE_TYPES.includes(mime.split(';')[0].toLowerCase())) return null;
  if (!Number.isFinite(ms) || ms < VOICE_MIN_MS - 100 || ms > VOICE_MAX_MS + 1000) return null;
  if (data.length < 100 || data.length > VOICE_MAX_B64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  return { mime, ms: Math.min(ms, VOICE_MAX_MS), data };
}

/** Tidies typed chat: single spaces, trimmed, and at most CHAT_MAX_LENGTH characters. */
export function cleanChatText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH);
}

/** What someone is doing in the chat, shown to the others as "typing…", "speaking…" or "reacting…". null = nothing. */
export type TypingKind = 'text' | 'voice' | 'react';
export const TYPING_KINDS: readonly TypingKind[] = ['text', 'voice', 'react'];
/** A sender repeats its signal this often while it lasts (ms)... */
export const TYPING_BEAT_MS = 2000;
/** ...and a receiver forgets it after this long without a repeat (ms). */
export const TYPING_EXPIRE_MS = 4500;

/** Checks a typing signal from a browser: one of the three kinds, or null for "stopped". */
export function cleanTyping(raw: unknown): TypingKind | null {
  return typeof raw === 'string' && (TYPING_KINDS as readonly string[]).includes(raw) ? (raw as TypingKind) : null;
}

/** The most telling thing when several are going on at once: a voice note, then typing, then a reaction. */
export function strongestTyping(kinds: readonly (TypingKind | null)[]): TypingKind | null {
  for (const k of ['voice', 'text', 'react'] as const) if (kinds.includes(k)) return k;
  return null;
}

/** Someone else's signal, as the room relays it. */
export interface TypingEvent {
  seat: number;
  name: string;
  kind: TypingKind | null;
}
