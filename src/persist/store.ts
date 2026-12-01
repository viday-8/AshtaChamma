import type { BotLevel } from '../game/playerConfig';
import type { GameState } from '../game/types';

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
  write(SAVE_KEY, state);
}

export function loadGame(): GameState | null {
  const value = read<unknown>(SAVE_KEY);
  return looksLikeGameState(value) && value.phase !== 'GAME_OVER' ? value : null;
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

export interface Settings {
  botDelayMs: number;
  defaultTestMode: boolean;
  defaultBotLevel: BotLevel;
  animate: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  botDelayMs: 0,
  defaultTestMode: true,
  defaultBotLevel: 'normal',
  animate: true,
};

export function loadSettings(): Settings {
  const value = read<Partial<Settings>>(SETTINGS_KEY);
  const merged = { ...DEFAULT_SETTINGS, ...(value ?? {}) };
  // Bots play instantly. Older saved settings with a delay are ignored.
  merged.botDelayMs = 0;
  return merged;
}

export function saveSettings(settings: Settings): void {
  write(SETTINGS_KEY, settings);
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
