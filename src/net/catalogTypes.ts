import { AUTO_CLIPS, EMOJI_REACTIONS, PHRASES, VOICE_CLIPS } from '../game/reactions';

export const GAME_AUDIO_EVENTS = ['kill', ...AUTO_CLIPS] as const;
export type GameAudioEvent = (typeof GAME_AUDIO_EVENTS)[number];
export type EventAudioMap = Partial<Record<GameAudioEvent, string>>;
export const DEFAULT_EVENT_AUDIO: EventAudioMap = { double: 'double', triple: 'triple', revenge: 'revenge', centre: 'centre' };

/**
 * The list of emojis, quick phrases and voice clips players can send. The ones that come with the game are the
 * "built-in" items; the admin can hide any of them and add his own (a custom emoji, a custom phrase, a custom
 * uploaded voice clip). Clips that play automatically for events are not part of this list; Fahhhh is also available
 * as a manual voice reaction.
 */
export type CatalogKind = 'emoji' | 'phrase' | 'voice';
export const CATALOG_KINDS: readonly CatalogKind[] = ['emoji', 'phrase', 'voice'];

export interface CatalogItem {
  /** Emoji: the emoji itself. Phrase: "p0".."p7" for built-in ones. Voice: the clip's id. Custom items: "c_" and 16 hex digits. */
  id: string;
  kind: CatalogKind;
  /** The emoji, the phrase, or the voice clip's name. */
  text: string;
  builtin: boolean;
  enabled: boolean;
  /** Hidden from player reactions while this clip is assigned to an automatic game event. */
  eventAssigned?: boolean;
  /** Custom voice clips: how loud to play it (measured when it was uploaded, so every clip is equally loud). */
  gain?: number;
  /** Admin volume multiplier, from silence (0) to twice the normal level (2). */
  volume?: number;
  /** Voice clip edit points in seconds. */
  duration?: number;
  trimStart?: number;
  trimEnd?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
}

export interface CatalogData {
  items: CatalogItem[];
}

/** A player keeps at most this many favourites of each kind. */
export const FAVOURITE_MAX = 5;

export const CATALOG_LIMITS = {
  emojis: 40,
  phrases: 40,
  customClips: 30,
  maxClipSeconds: 20,
  phraseMax: 40,
  phraseMin: 2,
  labelMax: 40,
  clipBytesMax: 600_000,
} as const;

export const CUSTOM_ID = /^c_[a-f0-9]{16}$/;

/** The items that come with the game, in their usual order. */
export function builtinItems(): CatalogItem[] {
  return [
    ...EMOJI_REACTIONS.map((emoji): CatalogItem => ({ id: emoji, kind: 'emoji', text: emoji, builtin: true, enabled: true })),
    ...PHRASES.map((text, i): CatalogItem => ({ id: `p${i}`, kind: 'phrase', text, builtin: true, enabled: true })),
    ...VOICE_CLIPS.map((clip): CatalogItem => ({ id: clip.id, kind: 'voice', text: clip.label, builtin: true, enabled: true, eventAssigned: Object.values(DEFAULT_EVENT_AUDIO).includes(clip.id) })),
    ...AUTO_CLIPS.map((id): CatalogItem => ({ id, kind: 'voice', text: ({ double: 'Double kill', triple: 'Triple kill', revenge: 'Revenge kill', centre: 'First to centre' } as const)[id], builtin: true, enabled: true, eventAssigned: Object.values(DEFAULT_EVENT_AUDIO).includes(id) })),
  ];
}

/** The ids a reaction may use, by kind (what the room server checks a reaction against). */
export interface AllowedIds {
  emoji: string[];
  phrase: string[];
  voice: string[];
}

export function allowedFrom(items: CatalogItem[]): AllowedIds {
  const pick = (kind: CatalogKind) => items.filter((i) => i.kind === kind && i.enabled).map((i) => i.id);
  // An emoji reaction carries the emoji itself; phrases and clips are sent by id.
  return { emoji: items.filter((i) => i.kind === 'emoji' && i.enabled).map((i) => i.text), phrase: pick('phrase'), voice: pick('voice') };
}

export type Favourites = Record<CatalogKind, string[]>;
export const NO_FAVOURITES: Favourites = { emoji: [], phrase: [], voice: [] };
