/**
 * What the app and the room server say to each other about usage, problems and ideas.
 * Nothing here holds a name, a chat message or any account detail: only anonymous ids, counts and
 * short technical facts.
 */
export const EVENT_TYPES = ['session_start', 'game_start', 'game_over', 'error', 'screen'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export type EventValue = string | number | boolean;

/** One thing that happened in the app. `visitor` is a random id kept on the device; `session` is one visit. */
export interface AppEvent {
  type: EventType;
  visitor: string;
  session: string;
  data?: Record<string, EventValue>;
}

/** An event as the server keeps it. */
export interface StoredEvent extends AppEvent {
  ts: number;
}

/** One step the app took, in plain words, kept so a bug report can show what led up to it. */
export interface ReportStep {
  n: number;
  /** Milliseconds since the first of these steps (so the timing between steps is clear). */
  at: number;
  kind: 'screen' | 'decision' | 'action' | 'result' | 'error' | 'setting' | 'info';
  text: string;
  /** More detail: the options the player had, the numbers waiting, and so on. */
  detail?: string;
}

export interface BugReport {
  issue: string;
  steps: ReportStep[];
  /** A compact copy of the game as it was (JSON text), when the report was sent from a game. */
  snapshot?: string;
  env: Record<string, EventValue>;
}

export const SUGGESTION_CATEGORIES = ['gameplay', 'design', 'new-feature', 'other'] as const;
export type SuggestionCategory = (typeof SUGGESTION_CATEGORIES)[number];

export interface SuggestionInput {
  text: string;
  category: SuggestionCategory;
}

export type ItemStatus = 'new' | 'seen' | 'done';

export interface StoredReport extends BugReport {
  id: number;
  ts: number;
  status: ItemStatus;
}

export interface StoredSuggestion extends SuggestionInput {
  id: number;
  ts: number;
  status: ItemStatus;
}

export const SUMMARY_RANGES = ['24h', '7d', '30d'] as const;
export type SummaryRange = (typeof SUMMARY_RANGES)[number];

/** Everything the dashboard draws, worked out by the server. */
export interface Summary {
  range: SummaryRange;
  from: number;
  to: number;
  bucketMs: number;
  totals: {
    visitors: number;
    newVisitors: number;
    returningVisitors: number;
    sessions: number;
    games: number;
    gamesFinished: number;
    errors: number;
  };
  series: { t: number; sessions: number; games: number; errors: number }[];
  /** Sessions started in each hour of the day (0 to 23), in the viewer's time zone. */
  hours: number[];
  byMode: Record<string, number>;
  byDevice: Record<string, number>;
  byLanguage: Record<string, number>;
  byScreen: Record<string, number>;
  topErrors: { message: string; count: number; last: number }[];
  avgTurnsPerGame: number | null;
  /** People playing right now (from the live counts). */
  live: { total: number; local: number; teamLocal: number; online: number; teamOnline: number } | null;
  counts: { reportsNew: number; suggestionsNew: number };
}
