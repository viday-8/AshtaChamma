import {
  EVENT_TYPES,
  SUGGESTION_CATEGORIES,
  type AppEvent,
  type BugReport,
  type EventValue,
  type PlayerDetail,
  type Reporter,
  type ItemStatus,
  type ReportStep,
  type StoredEvent,
  type StoredReport,
  type StoredSuggestion,
  type SuggestionInput,
  type Summary,
  type SummaryRange,
} from '../../src/net/telemetryTypes';

/* ───────── Checking what arrives. The server never trusts the app. ───────── */

const ID = /^[A-Za-z0-9-]{8,64}$/;
/** The only facts an event may carry. Anything else is dropped. */
const EVENT_KEYS = ['mode', 'players', 'humans', 'lang', 'device', 'theme', 'screen', 'message', 'source', 'turns', 'finished', 'viewport', 'seconds', 'signedIn'];
const REPORT_ENV_KEYS = ['version', 'language', 'theme', 'device', 'viewport', 'userAgent', 'screen', 'mode', 'sound', 'online', 'timeZone', 'sentAt', 'gameTime'];
const STEP_KINDS = ['screen', 'decision', 'action', 'result', 'error', 'setting', 'info'];

function clip(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function cleanData(raw: unknown, allowed: readonly string[], maxText: number): Record<string, EventValue> {
  const out: Record<string, EventValue> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!allowed.includes(key)) continue;
    if (typeof value === 'string') out[key] = value.slice(0, maxText);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value;
  }
  return out;
}

export function validateEvent(raw: unknown): AppEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  const type = EVENT_TYPES.find((t) => t === e.type);
  if (!type || typeof e.visitor !== 'string' || typeof e.session !== 'string') return null;
  if (!ID.test(e.visitor) || !ID.test(e.session)) return null;
  return { type, visitor: e.visitor, session: e.session, data: cleanData(e.data, EVENT_KEYS, 160) };
}

function cleanStep(raw: unknown, index: number): ReportStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const kind = STEP_KINDS.find((k) => k === s.kind);
  const text = clip(s.text, 400);
  if (!kind || !text) return null;
  const detail = clip(s.detail, 3000);
  const clock = /^\d{2,4}:\d{2}$/.test(String(s.clock ?? '')) ? String(s.clock) : '';
  return {
    n: Number.isInteger(s.n) ? (s.n as number) : index + 1,
    at: Number.isFinite(s.at) ? Math.max(0, Math.round(s.at as number)) : 0,
    ...(clock ? { clock } : {}),
    kind: kind as ReportStep['kind'],
    text,
    ...(detail ? { detail } : {}),
  };
}

export function validateReport(raw: unknown): BugReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const issue = clip(r.issue, 2000).trim();
  if (issue.length < 3) return null;
  const steps = (Array.isArray(r.steps) ? r.steps : []).slice(-30).flatMap((s, i) => {
    const step = cleanStep(s, i);
    return step ? [step] : [];
  });
  const snapshot = clip(r.snapshot, 24_000);
  return { issue, steps, ...(snapshot ? { snapshot } : {}), env: cleanData(r.env, REPORT_ENV_KEYS, 300) };
}

export function validateSuggestion(raw: unknown): SuggestionInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const text = clip(s.text, 1500).trim();
  if (text.length < 3) return null;
  const category = SUGGESTION_CATEGORIES.find((c) => c === s.category) ?? 'other';
  return { text, category };
}

/* ───────── Where it is kept ───────── */

export interface TelemetryStore {
  addEvent(e: StoredEvent): void;
  eventsSince(ts: number): StoredEvent[];
  /** The time of the first event of each visitor seen in `visitors`. */
  firstSeen(visitors: string[]): Map<string, number>;
  addReport(r: BugReport, ts: number, by?: Reporter): number;
  reports(): StoredReport[];
  addSuggestion(s: SuggestionInput, ts: number, by?: Reporter): number;
  suggestions(): StoredSuggestion[];
  setStatus(kind: 'report' | 'suggestion', id: number, status: ItemStatus): boolean;
  /** Has this visit (session) already been counted? */
  hasSession(session: string): boolean;
  /** Has this device (visitor) ever been seen? */
  hasVisitor(visitor: string): boolean;
  /** Running totals that outlive the 90 days events are kept for. */
  bump(key: 'visits' | 'people', by?: number): void;
  counter(key: 'visits' | 'people'): number;
  /** Devices the owner (admin) has signed in on. They are not players: their visits and device are left out of the visitor numbers. */
  owners(): Set<string>;
  /** Marks a device as the owner's. True the first time. */
  markOwner(visitor: string): boolean;
  /** How many visits (opened tabs) this device has made. */
  sessionCount(visitor: string): number;
  /** Every visitor ever seen: whether they ever signed in, and when they were last seen. */
  visitors(): { visitor: string; signed: boolean; last: number }[];
  /** Removes events older than `ts`. */
  prune(ts: number): void;
  /** Running totals for each signed-in player. They outlive the 90 days events are kept for. */
  accountStats(): Map<string, AccountStats>;
  /** Events sent by one signed-in player since `ts`. */
  eventsFor(account: string, ts: number): StoredEvent[];
}

export interface AccountStats {
  /** Seconds spent in games (counted while playing, so unfinished games count too). */
  seconds: number;
  games: number;
  first: number;
  last: number;
}

/** What one event adds to a player's running totals. */
function statsAfter(old: AccountStats | undefined, e: StoredEvent): AccountStats {
  const next = old ? { ...old } : { seconds: 0, games: 0, first: e.ts, last: e.ts };
  next.last = Math.max(next.last, e.ts);
  if (e.type === 'play_time' && typeof e.data?.seconds === 'number') next.seconds += Math.max(0, Math.min(120, Math.round(e.data.seconds)));
  if (e.type === 'game_start') next.games += 1;
  return next;
}

export class MemoryStore implements TelemetryStore {
  private events: StoredEvent[] = [];
  private stats = new Map<string, AccountStats>();
  private reportList: StoredReport[] = [];
  private suggestionList: StoredSuggestion[] = [];
  private nextId = 1;

  addEvent(e: StoredEvent): void {
    this.events.push(e);
    if (e.account) this.stats.set(e.account, statsAfter(this.stats.get(e.account), e));
  }
  accountStats(): Map<string, AccountStats> {
    return this.stats;
  }
  eventsFor(account: string, ts: number): StoredEvent[] {
    return this.events.filter((e) => e.account === account && e.ts >= ts);
  }
  eventsSince(ts: number): StoredEvent[] {
    return this.events.filter((e) => e.ts >= ts);
  }
  firstSeen(visitors: string[]): Map<string, number> {
    const wanted = new Set(visitors);
    const out = new Map<string, number>();
    for (const e of this.events) {
      if (wanted.has(e.visitor) && (!out.has(e.visitor) || e.ts < out.get(e.visitor)!)) out.set(e.visitor, e.ts);
    }
    return out;
  }
  addReport(r: BugReport, ts: number, by?: Reporter): number {
    const id = this.nextId++;
    this.reportList.unshift({ ...r, ...(by ? { by } : {}), id, ts, status: 'new' });
    return id;
  }
  reports(): StoredReport[] {
    return this.reportList;
  }
  addSuggestion(s: SuggestionInput, ts: number, by?: Reporter): number {
    const id = this.nextId++;
    this.suggestionList.unshift({ ...s, ...(by ? { by } : {}), id, ts, status: 'new' });
    return id;
  }
  suggestions(): StoredSuggestion[] {
    return this.suggestionList;
  }
  setStatus(kind: 'report' | 'suggestion', id: number, status: ItemStatus): boolean {
    const list: { id: number; status: ItemStatus }[] = kind === 'report' ? this.reportList : this.suggestionList;
    const item = list.find((x) => x.id === id);
    if (!item) return false;
    item.status = status;
    return true;
  }
  private counters: Record<string, number> = {};
  hasSession(session: string): boolean {
    return this.events.some((e) => e.type === 'session_start' && e.session === session);
  }
  hasVisitor(visitor: string): boolean {
    return this.events.some((e) => e.visitor === visitor);
  }
  bump(key: 'visits' | 'people', by = 1): void {
    this.counters[key] = Math.max(0, (this.counters[key] ?? 0) + by);
  }
  private ownerSet = new Set<string>();
  owners(): Set<string> {
    return this.ownerSet;
  }
  markOwner(visitor: string): boolean {
    if (this.ownerSet.has(visitor)) return false;
    this.ownerSet.add(visitor);
    return true;
  }
  sessionCount(visitor: string): number {
    return new Set(this.events.filter((e) => e.type === 'session_start' && e.visitor === visitor).map((e) => e.session)).size;
  }
  counter(key: 'visits' | 'people'): number {
    return this.counters[key] ?? 0;
  }
  visitors(): { visitor: string; signed: boolean; last: number }[] {
    const seen = new Map<string, { visitor: string; signed: boolean; last: number }>();
    for (const e of this.events) {
      const v = seen.get(e.visitor) ?? { visitor: e.visitor, signed: false, last: 0 };
      if (e.data?.signedIn === true) v.signed = true;
      v.last = Math.max(v.last, e.ts);
      seen.set(e.visitor, v);
    }
    return [...seen.values()];
  }
  prune(ts: number): void {
    this.events = this.events.filter((e) => e.ts >= ts);
  }
}

/* ───────── Working out what the dashboard shows ───────── */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The step sizes the admin can choose for the graphs, in minutes. */
export const BUCKET_MINUTES = [1, 5, 15, 30, 60, 360, 1440] as const;
/** A graph never draws more points than this, however fine a step was asked for. */
const MAX_POINTS = 1500;

export const RANGE_MS: Record<SummaryRange, number> = { '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY };
const BUCKET_MS: Record<SummaryRange, number> = { '24h': HOUR, '7d': 6 * HOUR, '30d': DAY };

function bump(map: Record<string, number>, key: unknown): void {
  const k = typeof key === 'string' && key ? key : 'unknown';
  map[k] = (map[k] ?? 0) + 1;
}

/** A named range ending now, or any span the admin chose (start and end in milliseconds). */
export type SummaryWindow = SummaryRange | { from: number; to: number };

const MAX_SPAN = 92 * DAY;

/** What is going on in the last few minutes, for the admin's live commentary on the home screen. */
export interface Pulse {
  /** People on the site in the last 5 minutes (the owner's own devices are left out). */
  visitors: number;
  /** Of those, how many are signed in and how many are guests. */
  signedIn: number;
  guests: number;
  /** People whose latest game event is a start (in the last 30 minutes), by kind of game. */
  inGame: { total: number; online: number; vsBots: number; passAndPlay: number };
  gamesStarted15m: number;
  gamesFinished15m: number;
  /** The newest games to start or finish, oldest first. */
  recent: { ts: number; type: 'game_start' | 'game_over'; mode: string; players: number; humans: number }[];
}

/** Counts visits, games and errors in a window of time, hour by hour or day by day, for the dashboard. */
export function pulseOf(store: TelemetryStore, now: number): Pulse {
  const owners = store.owners();
  const events = store.eventsSince(now - 30 * 60_000).filter((e) => !owners.has(e.visitor) || e.type === 'game_start' || e.type === 'game_over');
  const recentSince = now - 5 * 60_000;
  const visitors = new Set<string>();
  const signed = new Set<string>();
  const lastGame = new Map<string, { type: string; mode: string; humans: number; players: number }>();
  let started = 0;
  let finished = 0;
  const recent: Pulse['recent'] = [];
  for (const e of events) {
    const d = e.data ?? {};
    if (e.ts >= recentSince && !owners.has(e.visitor)) {
      visitors.add(e.visitor);
      if (e.account) signed.add(e.visitor);
    }
    if (e.type === 'game_start' || e.type === 'game_over') {
      lastGame.set(e.session, { type: e.type, mode: String(d.mode ?? ''), humans: Number(d.humans) || 1, players: Number(d.players) || 0 });
      if (e.ts >= now - 15 * 60_000) {
        if (e.type === 'game_start') started += 1;
        else finished += 1;
      }
      recent.push({ ts: e.ts, type: e.type, mode: String(d.mode ?? ''), players: Number(d.players) || 0, humans: Number(d.humans) || 1 });
    }
  }
  const inGame = { total: 0, online: 0, vsBots: 0, passAndPlay: 0 };
  for (const g of lastGame.values()) {
    if (g.type !== 'game_start') continue;
    inGame.total += 1;
    if (g.mode === 'online') inGame.online += 1;
    else if (g.humans <= 1) inGame.vsBots += 1;
    else inGame.passAndPlay += 1;
  }
  return { visitors: visitors.size, signedIn: signed.size, guests: Math.max(0, visitors.size - signed.size), inGame, gamesStarted15m: started, gamesFinished15m: finished, recent: recent.slice(-8) };
}

export function summarize(
  store: TelemetryStore,
  window: SummaryWindow,
  now: number,
  tzOffsetMinutes = 0,
  live: Summary['live'] = null,
  bucketMinutes?: number,
): Summary {
  let from: number;
  let to: number;
  if (typeof window === 'string') {
    to = now;
    from = now - RANGE_MS[window];
  } else {
    to = Math.min(window.to, now + DAY);
    from = Math.max(window.from, to - MAX_SPAN);
    if (!(from < to)) from = to - HOUR;
  }
  // A day or two shows hour by hour; anything longer shows day by day (days start at the viewer's midnight).
  let bucketMs = to - from <= 48 * HOUR ? HOUR : DAY;
  // A step chosen by the admin: as fine as asked, but coarser if that would draw too many points.
  const asked = BUCKET_MINUTES.find((m) => m === bucketMinutes);
  if (asked) {
    const allowed = BUCKET_MINUTES.map((m) => m * 60_000).filter((ms) => (to - from) / ms <= MAX_POINTS);
    bucketMs = Math.max(asked * 60_000, allowed[0] ?? DAY);
  }
  const tzMs = tzOffsetMinutes * 60_000;
  const localFirst = Math.floor((from - tzMs) / bucketMs) * bucketMs;
  const events = store.eventsSince(from).filter((e) => e.ts <= to);
  // The owner's own devices play like anyone, but they are not visitors: only their games and play time count.
  const owners = store.owners();
  const series: Summary['series'] = [];
  for (let t = localFirst; t + tzMs < to; t += bucketMs) series.push({ t: t + tzMs, sessions: 0, games: 0, errors: 0, playSeconds: 0 });
  if (series.length === 0) series.push({ t: localFirst + tzMs, sessions: 0, games: 0, errors: 0, playSeconds: 0 });

  const visitors = new Set<string>();
  const sessions = new Set<string>();
  const hours = Array.from({ length: 24 }, () => 0);
  const byMode: Record<string, number> = {};
  const byDevice: Record<string, number> = {};
  const byLanguage: Record<string, number> = {};
  const byScreen: Record<string, number> = {};
  const errorGroups = new Map<string, { count: number; last: number }>();
  let games = 0;
  let gamesFinished = 0;
  let turns = 0;
  let turnGames = 0;
  let seconds = 0;
  let secondGames = 0;
  let errors = 0;
  let playSeconds = 0;

  for (const e of events) {
    const mine = owners.has(e.visitor);
    if (mine && e.type !== 'game_start' && e.type !== 'game_over' && e.type !== 'play_time') continue;
    if (!mine) visitors.add(e.visitor);
    const index = Math.min(series.length - 1, Math.max(0, Math.floor((e.ts - tzMs - localFirst) / bucketMs)));
    const bucket = series[index];
    const d = e.data ?? {};
    if (e.type === 'session_start') {
      // A visit is counted once, however many times the page was refreshed.
      if (sessions.has(e.session)) continue;
      sessions.add(e.session);
      bucket.sessions += 1;
      const local = new Date(e.ts - tzMs);
      hours[local.getUTCHours()] += 1;
      bump(byDevice, d.device);
      bump(byLanguage, d.lang);
    } else if (e.type === 'game_start') {
      games += 1;
      bucket.games += 1;
      bump(byMode, d.mode);
    } else if (e.type === 'game_over') {
      gamesFinished += 1;
      if (typeof d.turns === 'number') {
        turns += d.turns;
        turnGames += 1;
      }
      if (typeof d.seconds === 'number' && d.seconds > 0) {
        seconds += d.seconds;
        secondGames += 1;
      }
    } else if (e.type === 'error') {
      errors += 1;
      bucket.errors += 1;
      const message = typeof d.message === 'string' && d.message ? d.message : 'Unknown error';
      const g = errorGroups.get(message) ?? { count: 0, last: 0 };
      g.count += 1;
      g.last = Math.max(g.last, e.ts);
      errorGroups.set(message, g);
    } else if (e.type === 'screen') {
      bump(byScreen, d.screen);
    } else if (e.type === 'play_time' && typeof d.seconds === 'number') {
      const s = Math.max(0, Math.min(120, d.seconds));
      playSeconds += s;
      bucket.playSeconds += s;
    }
  }

  const everyone = store.visitors().filter((v) => !owners.has(v.visitor));
  const guests = everyone.filter((v) => !v.signed);
  const first = store.firstSeen([...visitors]);
  let newVisitors = 0;
  for (const v of visitors) if ((first.get(v) ?? from) >= from) newVisitors += 1;

  return {
    range: typeof window === 'string' ? window : 'custom',
    from,
    to,
    bucketMs,
    totals: {
      visitors: visitors.size,
      newVisitors,
      returningVisitors: visitors.size - newVisitors,
      sessions: sessions.size,
      games,
      gamesFinished,
      errors,
      playSeconds: Math.round(playSeconds),
    },
    series,
    hours,
    byMode,
    byDevice,
    byLanguage,
    byScreen,
    topErrors: [...errorGroups.entries()]
      .map(([message, g]) => ({ message, count: g.count, last: g.last }))
      .sort((a, b) => b.count - a.count || b.last - a.last)
      .slice(0, 12),
    avgTurnsPerGame: turnGames ? Math.round((turns / turnGames) * 10) / 10 : null,
    avgSecondsPerGame: secondGames ? Math.round(seconds / secondGames) : null,
    registered: { total: 0, google: 0, username: 0, newInRange: 0 },
    guests: { total: guests.length, inRange: guests.filter((v) => v.last >= from && v.last <= to).length },
    live,
    counts: {
      reportsNew: store.reports().filter((r) => r.status === 'new').length,
      suggestionsNew: store.suggestions().filter((s) => s.status === 'new').length,
    },
  };
}

/* ───────── The Durable Object ───────── */

const RETENTION_MS = 90 * DAY;
const MAX_REPORTS = 500;
const MAX_SUGGESTIONS = 1000;
/** Most events one visitor may send in a minute (a loop in a buggy page must not fill the store). */
const MAX_EVENTS_PER_MINUTE = 60;

/** What the admin sees about one signed-in player's use of the game (the account details are added by the Worker). */
export function playerActivity(
  store: TelemetryStore,
  id: string,
  now: number,
  tzOffsetMinutes = 0,
): Pick<PlayerDetail, 'firstSeenAt' | 'lastSeenAt' | 'visits' | 'gamesStarted' | 'gamesFinished' | 'playSeconds' | 'days' | 'reports' | 'suggestions'> {
  const tzMs = tzOffsetMinutes * 60_000;
  const stats = store.accountStats().get(id);
  const events = store.eventsFor(id, now - RETENTION_MS);
  const firstLocal = Math.floor((now - tzMs) / DAY) * DAY - 29 * DAY;
  const days = Array.from({ length: 30 }, (_, i) => ({ t: firstLocal + i * DAY + tzMs, playSeconds: 0, games: 0 }));
  const sessions = new Set<string>();
  let gamesFinished = 0;
  for (const e of events) {
    sessions.add(e.session);
    if (e.type === 'game_over') gamesFinished += 1;
    const day = days[Math.floor((e.ts - tzMs - firstLocal) / DAY)];
    if (!day) continue;
    if (e.type === 'game_start') day.games += 1;
    if (e.type === 'play_time' && typeof e.data?.seconds === 'number') day.playSeconds += Math.max(0, Math.min(120, e.data.seconds));
  }
  return {
    firstSeenAt: stats?.first ?? null,
    lastSeenAt: stats?.last ?? null,
    visits: sessions.size,
    gamesStarted: stats?.games ?? 0,
    gamesFinished,
    playSeconds: stats?.seconds ?? 0,
    days,
    reports: store.reports().filter((r) => r.by?.id === id),
    suggestions: store.suggestions().filter((x) => x.by?.id === id),
  };
}

/** The SQL-backed store inside the Durable Object. */
class SqlStore implements TelemetryStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, type TEXT NOT NULL, visitor TEXT NOT NULL, session TEXT NOT NULL, data TEXT NOT NULL)`);
    try {
      sql.exec(`ALTER TABLE events ADD COLUMN signed INTEGER NOT NULL DEFAULT 0`);
    } catch {
      // Already there.
    }
    sql.exec(`CREATE INDEX IF NOT EXISTS events_ts ON events (ts)`);
    sql.exec(`CREATE INDEX IF NOT EXISTS events_visitor ON events (visitor)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL)`);
    sql.exec(`CREATE INDEX IF NOT EXISTS events_session ON events (session)`);
    try {
      sql.exec(`ALTER TABLE events ADD COLUMN account TEXT`);
    } catch {
      // Already there.
    }
    sql.exec(`CREATE INDEX IF NOT EXISTS events_account ON events (account)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS owner_devices (visitor TEXT PRIMARY KEY)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS account_stats (account TEXT PRIMARY KEY, seconds INTEGER NOT NULL, games INTEGER NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, status TEXT NOT NULL, body TEXT NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS suggestions (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, status TEXT NOT NULL, body TEXT NOT NULL)`);
  }

  addEvent(e: StoredEvent): void {
    this.sql.exec(
      'INSERT INTO events (ts, type, visitor, session, data, signed, account) VALUES (?, ?, ?, ?, ?, ?, ?)',
      e.ts,
      e.type,
      e.visitor,
      e.session,
      JSON.stringify(e.data ?? {}),
      e.data?.signedIn === true ? 1 : 0,
      e.account ?? null,
    );
    if (e.account) {
      const row = this.sql.exec('SELECT seconds, games, first, last FROM account_stats WHERE account = ?', e.account).toArray()[0];
      const next = statsAfter(row ? { seconds: row.seconds as number, games: row.games as number, first: row.first as number, last: row.last as number } : undefined, e);
      this.sql.exec(
        'INSERT INTO account_stats (account, seconds, games, first, last) VALUES (?, ?, ?, ?, ?) ON CONFLICT(account) DO UPDATE SET seconds = ?, games = ?, last = ?',
        e.account, next.seconds, next.games, next.first, next.last, next.seconds, next.games, next.last,
      );
    }
  }

  accountStats(): Map<string, AccountStats> {
    const out = new Map<string, AccountStats>();
    for (const r of this.sql.exec('SELECT account, seconds, games, first, last FROM account_stats').toArray()) {
      out.set(r.account as string, { seconds: r.seconds as number, games: r.games as number, first: r.first as number, last: r.last as number });
    }
    return out;
  }

  eventsFor(account: string, ts: number): StoredEvent[] {
    return this.sql
      .exec('SELECT ts, type, visitor, session, data FROM events WHERE account = ? AND ts >= ? ORDER BY ts', account, ts)
      .toArray()
      .map((row) => ({
        ts: row.ts as number,
        type: row.type as StoredEvent['type'],
        visitor: row.visitor as string,
        session: row.session as string,
        account,
        data: JSON.parse(row.data as string) as Record<string, EventValue>,
      }));
  }

  eventsSince(ts: number): StoredEvent[] {
    return this.sql
      .exec('SELECT ts, type, visitor, session, data FROM events WHERE ts >= ? ORDER BY ts', ts)
      .toArray()
      .map((row) => ({
        ts: row.ts as number,
        type: row.type as StoredEvent['type'],
        visitor: row.visitor as string,
        session: row.session as string,
        data: JSON.parse(row.data as string) as Record<string, EventValue>,
      }));
  }

  firstSeen(visitors: string[]): Map<string, number> {
    const out = new Map<string, number>();
    for (let i = 0; i < visitors.length; i += 50) {
      const chunk = visitors.slice(i, i + 50);
      const marks = chunk.map(() => '?').join(',');
      for (const row of this.sql.exec(`SELECT visitor, MIN(ts) AS first FROM events WHERE visitor IN (${marks}) GROUP BY visitor`, ...chunk).toArray()) {
        out.set(row.visitor as string, row.first as number);
      }
    }
    return out;
  }

  hasSession(session: string): boolean {
    return this.sql.exec("SELECT 1 AS x FROM events WHERE type = 'session_start' AND session = ? LIMIT 1", session).toArray().length > 0;
  }

  hasVisitor(visitor: string): boolean {
    return this.sql.exec('SELECT 1 AS x FROM events WHERE visitor = ? LIMIT 1', visitor).toArray().length > 0;
  }

  bump(key: 'visits' | 'people', by = 1): void {
    // Make sure the counter starts from what is already known, then add to it.
    const next = Math.max(0, this.counter(key) + by);
    this.sql.exec('INSERT INTO counters (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = ?', key, next, next);
  }

  owners(): Set<string> {
    return new Set(this.sql.exec('SELECT visitor FROM owner_devices').toArray().map((r) => r.visitor as string));
  }

  markOwner(visitor: string): boolean {
    if (this.sql.exec('SELECT 1 AS x FROM owner_devices WHERE visitor = ?', visitor).toArray().length > 0) return false;
    this.sql.exec('INSERT INTO owner_devices (visitor) VALUES (?)', visitor);
    return true;
  }

  sessionCount(visitor: string): number {
    return this.sql.exec("SELECT COUNT(DISTINCT session) AS n FROM events WHERE type = 'session_start' AND visitor = ?", visitor).one().n as number;
  }

  counter(key: 'visits' | 'people'): number {
    const row = this.sql.exec('SELECT value FROM counters WHERE name = ?', key).toArray()[0];
    if (row) return row.value as number;
    // First time: start from the visits and devices already in the events.
    const known =
      key === 'visits'
        ? (this.sql.exec("SELECT COUNT(DISTINCT session) AS n FROM events WHERE type = 'session_start'").one().n as number)
        : (this.sql.exec('SELECT COUNT(DISTINCT visitor) AS n FROM events').one().n as number);
    this.sql.exec('INSERT OR IGNORE INTO counters (name, value) VALUES (?, ?)', key, known);
    return known;
  }

  visitors(): { visitor: string; signed: boolean; last: number }[] {
    return this.sql
      .exec('SELECT visitor, MAX(signed) AS signed, MAX(ts) AS last FROM events GROUP BY visitor')
      .toArray()
      .map((r) => ({ visitor: r.visitor as string, signed: (r.signed as number) === 1, last: r.last as number }));
  }

  addReport(r: BugReport, ts: number, by?: Reporter): number {
    this.sql.exec('INSERT INTO reports (ts, status, body) VALUES (?, ?, ?)', ts, 'new', JSON.stringify(by ? { ...r, by } : r));
    this.sql.exec(`DELETE FROM reports WHERE id NOT IN (SELECT id FROM reports ORDER BY id DESC LIMIT ${MAX_REPORTS})`);
    return this.sql.exec('SELECT last_insert_rowid() AS id').one().id as number;
  }

  reports(): StoredReport[] {
    return this.sql
      .exec('SELECT id, ts, status, body FROM reports ORDER BY id DESC')
      .toArray()
      .map((row) => ({ ...(JSON.parse(row.body as string) as BugReport), id: row.id as number, ts: row.ts as number, status: row.status as ItemStatus }));
  }

  addSuggestion(s: SuggestionInput, ts: number, by?: Reporter): number {
    this.sql.exec('INSERT INTO suggestions (ts, status, body) VALUES (?, ?, ?)', ts, 'new', JSON.stringify(by ? { ...s, by } : s));
    this.sql.exec(`DELETE FROM suggestions WHERE id NOT IN (SELECT id FROM suggestions ORDER BY id DESC LIMIT ${MAX_SUGGESTIONS})`);
    return this.sql.exec('SELECT last_insert_rowid() AS id').one().id as number;
  }

  suggestions(): StoredSuggestion[] {
    return this.sql
      .exec('SELECT id, ts, status, body FROM suggestions ORDER BY id DESC')
      .toArray()
      .map((row) => ({ ...(JSON.parse(row.body as string) as SuggestionInput), id: row.id as number, ts: row.ts as number, status: row.status as ItemStatus }));
  }

  setStatus(kind: 'report' | 'suggestion', id: number, status: ItemStatus): boolean {
    const table = kind === 'report' ? 'reports' : 'suggestions';
    const before = this.sql.exec(`SELECT COUNT(*) AS n FROM ${table} WHERE id = ?`, id).one().n as number;
    if (!before) return false;
    this.sql.exec(`UPDATE ${table} SET status = ? WHERE id = ?`, status, id);
    return true;
  }

  prune(ts: number): void {
    this.sql.exec('DELETE FROM events WHERE ts < ?', ts);
  }
}

/**
 * One Durable Object keeps all usage events, bug reports and suggestions. The Worker checks the
 * admin's login before it passes on a request to read or change anything.
 */
export class Telemetry {
  private store: TelemetryStore;
  private perVisitor = new Map<string, { minute: number; count: number }>();
  private lastPrune = 0;

  constructor(ctx: DurableObjectState) {
    this.store = new SqlStore(ctx.storage.sql);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = Date.now();
    const body = request.method === 'POST' ? await request.json().catch(() => null) : null;

    // Who the Worker says is behind this request (it checked the login token; the app cannot say it itself).
    const accountParam = url.searchParams.get('account') ?? '';
    const account = /^u_[a-f0-9]{24}$/.test(accountParam) ? accountParam : undefined;
    const by: Reporter | undefined = account ? { id: account, name: clip(url.searchParams.get('name'), 80) || 'player' } : undefined;

    if (url.pathname === '/event' && request.method === 'POST') {
      const list = Array.isArray(body) ? body.slice(0, 20) : [body];
      // The Worker says the owner (admin) is signed in on this request.
      const staff = url.searchParams.get('staff') === '1';
      let kept = 0;
      for (const raw of list) {
        const e = validateEvent(raw);
        if (!e || !this.allow(e.visitor, now)) continue;
        // A visit counts once: a refreshed page sends the same visit again, and that is ignored.
        if (e.type === 'session_start' && this.store.hasSession(e.session)) continue;
        const newDevice = !this.store.hasVisitor(e.visitor);
        // Start the running totals from what is already stored before this event changes anything (a fresh store counted the first one twice).
        this.store.counter('visits');
        this.store.counter('people');
        if (staff && this.store.markOwner(e.visitor)) {
          // First time this device is seen with the owner signed in: take back what it already added to the totals.
          if (!newDevice) this.store.bump('people', -1);
          this.store.bump('visits', -this.store.sessionCount(e.visitor));
        }
        this.store.addEvent({ ...e, ts: now, ...(account ? { account } : {}) });
        // The owner's devices (signed in or not) are never counted as visitors.
        const mine = staff || this.store.owners().has(e.visitor);
        if (!mine && e.type === 'session_start') this.store.bump('visits');
        if (!mine && newDevice) this.store.bump('people');
        kept += 1;
      }
      if (now - this.lastPrune > HOUR) {
        this.lastPrune = now;
        this.store.prune(now - RETENTION_MS);
      }
      return Response.json({ kept });
    }

    if (url.pathname === '/report' && request.method === 'POST') {
      const report = validateReport(body);
      if (!report) return Response.json({ error: 'Describe the problem in a few words first.' }, { status: 400 });
      return Response.json({ id: this.store.addReport(report, now, by) }, { status: 201 });
    }

    if (url.pathname === '/suggestion' && request.method === 'POST') {
      const suggestion = validateSuggestion(body);
      if (!suggestion) return Response.json({ error: 'Write your idea in a few words first.' }, { status: 400 });
      return Response.json({ id: this.store.addSuggestion(suggestion, now, by) }, { status: 201 });
    }

    if (url.pathname === '/summary' && request.method === 'POST') {
      const input = body as { range?: string; from?: number; to?: number; tz?: number; bucket?: number; live?: Summary['live'] } | null;
      const tz = Number.isFinite(input?.tz) ? Math.max(-840, Math.min(840, input!.tz as number)) : 0;
      // A chosen span of time, or one of the named ranges.
      const window: SummaryWindow =
        Number.isFinite(input?.from) && Number.isFinite(input?.to)
          ? { from: input!.from as number, to: input!.to as number }
          : input?.range === '24h' || input?.range === '30d'
            ? input.range
            : '7d';
      return Response.json(summarize(this.store, window, now, tz, input?.live ?? null, input?.bucket));
    }

    // What is happening right now (the admin's live commentary).
    if (url.pathname === '/pulse') return Response.json(pulseOf(this.store, now));

    // The totals the home screen shows to everyone.
    if (url.pathname === '/visits') return Response.json({ visits: this.store.counter('visits'), people: this.store.counter('people') });

    // Running totals for every signed-in player (the admin's players list).
    if (url.pathname === '/playstats') return Response.json(Object.fromEntries(this.store.accountStats()));

    // One signed-in player's activity, reports and suggestions.
    if (url.pathname === '/player' && request.method === 'POST') {
      const input = body as { id?: string; tz?: number } | null;
      if (typeof input?.id !== 'string' || !/^u_[a-f0-9]{24}$/.test(input.id)) return Response.json({ error: 'Bad request.' }, { status: 400 });
      const tz = Number.isFinite(input.tz) ? Math.max(-840, Math.min(840, input.tz as number)) : 0;
      return Response.json(playerActivity(this.store, input.id, now, tz));
    }

    if (url.pathname === '/reports') return Response.json(this.store.reports());
    if (url.pathname === '/suggestions') return Response.json(this.store.suggestions());

    if (url.pathname === '/status' && request.method === 'POST') {
      const s = body as { kind?: string; id?: number; status?: string } | null;
      const status = (['new', 'seen', 'done'] as const).find((x) => x === s?.status);
      if ((s?.kind !== 'report' && s?.kind !== 'suggestion') || !Number.isInteger(s.id) || !status) {
        return Response.json({ error: 'Bad request.' }, { status: 400 });
      }
      return Response.json({ ok: this.store.setStatus(s.kind, s.id as number, status) });
    }

    return Response.json({ error: 'Not found.' }, { status: 404 });
  }

  /** At most MAX_EVENTS_PER_MINUTE events a minute from one visitor. */
  private allow(visitor: string, now: number): boolean {
    const minute = Math.floor(now / 60_000);
    const seen = this.perVisitor.get(visitor);
    if (!seen || seen.minute !== minute) {
      if (this.perVisitor.size > 5000) this.perVisitor.clear();
      this.perVisitor.set(visitor, { minute, count: 1 });
      return true;
    }
    seen.count += 1;
    return seen.count <= MAX_EVENTS_PER_MINUTE;
  }
}
