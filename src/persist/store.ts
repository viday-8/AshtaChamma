import type { BotLevel } from '../game/playerConfig';
import type { GameState } from '../game/types';
import type { DeviceClass, LayoutChoice, LayoutPrefs } from '../ui/layoutPrefs';

/**
 * Local storage helpers. Every call is wrapped so that a browser with storage
 * turned off still runs the game, just without saving.
 */
const SAVE_KEY = 'chintapikkala.save.v1';
const HISTORY_KEY = 'chintapikkala.history.v1';
const SETTINGS_KEY = 'chintapikkala.settings.v1';
const PROFILES_KEY = 'chintapikkala.profiles.v1';
const MAX_HISTORY = 50;
const MAX_PROFILES = 12;

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or disabled: the game keeps working without saving.
  }
}

function remove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore.
  }
}

function looksLikeGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<GameState>;
  return (
    Array.isArray(v.coins) &&
    Array.isArray(v.captures) &&
    Array.isArray(v.log) &&
    typeof v.phase === 'string' &&
    !!v.config &&
    Array.isArray(v.config.seats)
  );
}

export function saveGame(state: GameState): void {
  // The save time lets a game that is picked up later count only the time it was open (see loadGame).
  write(SAVE_KEY, { ...state, savedAt: Date.now() });
}

export function loadGame(): GameState | null {
  const value = read<unknown>(SAVE_KEY);
  if (!looksLikeGameState(value) || value.phase === 'GAME_OVER') return null;
  // Time away does not count on the game clock: move the start forward by the time the game sat saved.
  const { savedAt, ...game } = value as GameState & { savedAt?: number };
  if (game.startedAt !== undefined && typeof savedAt === 'number') game.startedAt += Math.max(0, Date.now() - savedAt);
  return game;
}

export function clearGame(): void {
  remove(SAVE_KEY);
}

export interface HistoryEntry {
  id: string;
  finishedAt: string;
  winnerName: string;
  seatNames: string[];
  captures: number[];
  turns: number;
  /** How long the game took, in seconds. Missing for older games. */
  seconds?: number;
  mode: 'local' | 'online';
}

export function loadHistory(): HistoryEntry[] {
  const value = read<HistoryEntry[]>(HISTORY_KEY);
  return Array.isArray(value) ? value : [];
}

export function appendHistory(entry: HistoryEntry): void {
  const next = [entry, ...loadHistory()].slice(0, MAX_HISTORY);
  write(HISTORY_KEY, next);
}

export function clearHistory(): void {
  remove(HISTORY_KEY);
}

/** The colour palette of the whole app (the buttons for Throw and the bonus stay gold in every palette). */
export type PaletteName = 'violet' | 'gold' | 'ocean' | 'mint' | 'rose' | 'sunset';
export const PALETTES: { name: PaletteName; label: string; swatch: string }[] = [
  { name: 'violet', label: 'Violet', swatch: '#8177ff' },
  { name: 'gold', label: 'Classic gold', swatch: '#e9b949' },
  { name: 'ocean', label: 'Ocean', swatch: '#3b8ff0' },
  { name: 'mint', label: 'Mint', swatch: '#17b890' },
  { name: 'rose', label: 'Rose', swatch: '#ec5b7a' },
  { name: 'sunset', label: 'Sunset', swatch: '#f07a3a' },
];

export interface Settings {
  botDelayMs: number;
  defaultTestMode: boolean;
  defaultBotLevel: BotLevel;
  animate: boolean;
  /** Game sounds (see ui/sound.ts). */
  sound: boolean;
  /** A short phone buzz on throws, kills and your turn. */
  vibration: boolean;
  /** Colour-blind-safe seat colours. */
  colorBlind: boolean;
  /** Bigger text. */
  largeText: boolean;
  /** Share anonymous usage counts (no names or chat) so the game can be improved. */
  analytics: boolean;
  /** The language of the game's text. */
  language: 'en' | 'te' | 'hi';
  /** The colour palette, kept on this device. */
  palette: PaletteName;
  /** Show the Hint button when there is a choice of move. */
  hints: boolean;
  /** Keep the screen from dimming during a game. On unless turned off. */
  keepAwake?: boolean;
  /** Friends see that you are online. Turn on to show as offline to everyone. */
  appearOffline?: boolean;
  /** Seconds a player has to move before a move is played for them; 0 = no limit. */
  moveTimer: number;
  /** Draw every player's path on the board as arrows in their colour. On unless turned off. */
  showPaths?: boolean;
  /** The game screen's layout for each kind of device: the layout chosen, and the player's own (see ui/layoutPrefs.ts). */
  layouts?: {
    choice?: Partial<Record<DeviceClass, LayoutChoice>>;
    custom?: Partial<Record<DeviceClass, LayoutPrefs>>;
  };
}

export const DEFAULT_SETTINGS: Settings = {
  botDelayMs: 0,
  defaultTestMode: true,
  defaultBotLevel: 'mixed',
  animate: true,
  sound: true,
  vibration: true,
  keepAwake: true,
  colorBlind: false,
  largeText: false,
  hints: true,
  moveTimer: 0,
  palette: 'violet',
  language: 'en',
  analytics: true,
};

export function loadSettings(): Settings {
  const value = read<Partial<Settings>>(SETTINGS_KEY);
  const merged = { ...DEFAULT_SETTINGS, ...(value ?? {}) };
  // Bots play instantly. Older saved settings with a delay are ignored.
  merged.botDelayMs = 0;
  return merged;
}

/**
 * Saves the settings. Layouts are kept as they are stored: a screen that holds an older copy of the
 * settings cannot wipe a layout changed in the meantime (layouts are saved with saveLayouts).
 */
export function saveSettings(settings: Settings): void {
  const layouts = read<Partial<Settings>>(SETTINGS_KEY)?.layouts;
  write(SETTINGS_KEY, layouts ? { ...settings, layouts } : settings);
}

export function saveLayouts(layouts: Settings['layouts']): void {
  write(SETTINGS_KEY, { ...loadSettings(), layouts });
}

/** Recently used player names, offered as suggestions in setup. */
export function loadProfiles(): string[] {
  const value = read<string[]>(PROFILES_KEY);
  return Array.isArray(value) ? value.filter((n) => typeof n === 'string') : [];
}

export function rememberNames(names: string[]): void {
  const cleaned = names.map((n) => n.trim()).filter((n) => n.length > 0);
  const merged = [...cleaned, ...loadProfiles().filter((n) => !cleaned.includes(n))];
  write(PROFILES_KEY, merged.slice(0, MAX_PROFILES));
}
