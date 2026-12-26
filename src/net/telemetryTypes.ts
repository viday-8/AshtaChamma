/**
 * What the app and the room server say to each other about usage, problems and ideas.
 * Nothing here holds a name or a chat message: only random ids, counts and short technical facts. For a
 * signed-in player the server (not the app) adds their account id, so their own play time can be shown.
 */
export const EVENT_TYPES = ['session_start', 'game_start', 'game_over', 'error', 'screen', 'play_time'] as const;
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
  /** The signed-in player this came from, worked out by the server from the login token (never sent by the app). */
  account?: string;
}

/** Who sent a report or suggestion, when they were signed in. Guests have none. Set by the server. */
export interface Reporter {
  id: string;
  /** The name they sign in with (their username, or their Google email). */
  name: string;
}

/** One step the app took, in plain words, kept so a bug report can show what led up to it. */
export interface ReportStep {
  n: number;
  /** Milliseconds since the first of these steps (so the timing between steps is clear). */
  at: number;
  kind: 'screen' | 'decision' | 'action' | 'result' | 'error' | 'setting' | 'info';
  text: string;
  /** The game clock (mm:ss) when this happened, if a game was being played. */
  clock?: string;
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
  by?: Reporter;
  id: number;
  ts: number;
  status: ItemStatus;
}

export interface StoredSuggestion extends SuggestionInput {
  by?: Reporter;
  id: number;
  ts: number;
  status: ItemStatus;
}

export const SUMMARY_RANGES = ['24h', '7d', '30d'] as const;
export type SummaryRange = (typeof SUMMARY_RANGES)[number];

/** Everything the dashboard draws, worked out by the server. */
export interface Summary {
  /** A named range, or 'custom' for a chosen day or span of days. */
  range: SummaryRange | 'custom';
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
    /** Seconds of play by everyone in the range. */
    playSeconds: number;
  };
  series: { t: number; sessions: number; games: number; errors: number; /** Seconds spent in games by everyone, in this step. */ playSeconds: number }[];
  /** Sessions started in each hour of the day (0 to 23), in the viewer's time zone. */
  hours: number[];
  byMode: Record<string, number>;
  byDevice: Record<string, number>;
  byLanguage: Record<string, number>;
  byScreen: Record<string, number>;
  topErrors: { message: string; count: number; last: number }[];
  avgTurnsPerGame: number | null;
  /** Players who made an account (the admin is not counted). */
  registered: { total: number; google: number; username: number; newInRange: number };
  /** People who play without signing in. Counted by device, so one person on two devices counts twice. */
  guests: { total: number; inRange: number };
  /** Average length of a finished game, in seconds. */
  avgSecondsPerGame: number | null;
  /** People playing right now (from the live counts). */
  live: { total: number; local: number; teamLocal: number; online: number; teamOnline: number } | null;
  counts: { reportsNew: number; suggestionsNew: number };
}

/** One registered player, as the admin sees them in the players list. */
export interface PlayerSummary {
  id: string;
  displayName: string;
  loginName: string;
  method: 'google' | 'username';
  createdAt: number;
  gamesPlayed: number;
  /** Total time in games, in seconds. */
  totalSeconds: number;
  lastPlayedAt: number | null;
  /** The email addresses we hold for this player (Google and the one typed at sign-up). */
  emails: string[];
  /** Time actually spent in games, counted while playing (finished or not), in seconds. */
  playSeconds: number;
  /** The last time they were seen using the game. */
  lastSeenAt: number | null;
  /** XP earned in online games, the level it makes (one level per 50 XP), and online games won. */
  xp: number;
  level: number;
  won: number;
}

/** What the admin sees when opening one registered player. */
export interface PlayerDetail {
  id: string;
  displayName: string;
  loginName: string;
  method: 'google' | 'username';
  emails: string[];
  createdAt: number;
  firstSeenAt: number | null;
  lastSeenAt: number | null;
  /** Visits (opened tabs) while signed in, in the last 90 days. */
  visits: number;
  gamesStarted: number;
  gamesFinished: number;
  playSeconds: number;
  /** The last 30 days, one step per day (local days), oldest first. */
  days: { t: number; playSeconds: number; games: number }[];
  reports: StoredReport[];
  suggestions: StoredSuggestion[];
}

/** The totals shown on the home screen. */
export interface VisitTotals {
  /** Every visit ever counted (one per opened tab). */
  visits: number;
  /** Every different device that ever visited. */
  people: number;
}
