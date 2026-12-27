import { credit, type CoinStore } from './coins';

/**
 * Daily challenges: three small goals a day (the same for everyone), reset at midnight India time.
 * Progress comes from finished games. Each goal pays coins once, the moment it is reached.
 */
export type Metric = 'played' | 'won' | 'kills' | 'xp';

export interface DailyDef {
  id: string;
  /** English text (run through t() on the page). */
  title: string;
  metric: Metric;
  target: number;
  coins: number;
}

const POOL: DailyDef[][] = [
  [
    { id: 'play2', title: 'Play 2 games', metric: 'played', target: 2, coins: 80 },
    { id: 'play4', title: 'Play 4 games', metric: 'played', target: 4, coins: 150 },
  ],
  [
    { id: 'win1', title: 'Win a game', metric: 'won', target: 1, coins: 150 },
    { id: 'win2', title: 'Win 2 games', metric: 'won', target: 2, coins: 250 },
  ],
  [
    { id: 'kill3', title: 'Kill 3 coins', metric: 'kills', target: 3, coins: 100 },
    { id: 'kill6', title: 'Kill 6 coins', metric: 'kills', target: 6, coins: 180 },
  ],
  [
    { id: 'xp40', title: 'Earn 40 XP', metric: 'xp', target: 40, coins: 100 },
    { id: 'xp100', title: 'Earn 100 XP', metric: 'xp', target: 100, coins: 200 },
  ],
];

const IST_MS = 330 * 60_000;
/** The day a moment belongs to, as 2026-12-27 (India time). */
export const dayOf = (now: number): string => new Date(now + IST_MS).toISOString().slice(0, 10);

const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Today's three goals: three of the four kinds, each in an easy or a harder size. The same for everyone. */
export function challengesOn(day: string): DailyDef[] {
  const h = hash(day);
  const skip = h % POOL.length;
  return POOL.flatMap((group, i) => (i === skip ? [] : [group[(h >> (i + 3)) & 1]]));
}

export interface DailyStore {
  /** What a player has done on a day, by kind. */
  get(id: string, day: string): Partial<Record<Metric, number>>;
  add(id: string, day: string, metric: Metric, delta: number): void;
}

export class MemoryDaily implements DailyStore {
  private rows = new Map<string, number>();
  get(id: string, day: string) {
    const out: Partial<Record<Metric, number>> = {};
    for (const m of ['played', 'won', 'kills', 'xp'] as const) {
      const v = this.rows.get(`${id}|${day}|${m}`);
      if (v) out[m] = v;
    }
    return out;
  }
  add(id: string, day: string, metric: Metric, delta: number) {
    const k = `${id}|${day}|${metric}`;
    this.rows.set(k, (this.rows.get(k) ?? 0) + delta);
  }
}

export class SqlDaily implements DailyStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS daily_progress (account_id TEXT NOT NULL, day TEXT NOT NULL, metric TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY (account_id, day, metric))');
  }
  get(id: string, day: string) {
    const out: Partial<Record<Metric, number>> = {};
    for (const r of this.sql.exec('SELECT metric, value FROM daily_progress WHERE account_id = ? AND day = ?', id, day).toArray()) out[r.metric as Metric] = Number(r.value);
    return out;
  }
  add(id: string, day: string, metric: Metric, delta: number) {
    this.sql.exec('INSERT INTO daily_progress (account_id, day, metric, value) VALUES (?, ?, ?, ?) ON CONFLICT (account_id, day, metric) DO UPDATE SET value = value + excluded.value', id, day, metric, delta);
  }
}

/** One finished game: adds to today's progress and pays any goal that was just reached. */
export function recordDaily(daily: DailyStore, coins: CoinStore, p: { account: string; won: boolean; xp?: number; kills?: number }, now: number): void {
  const day = dayOf(now);
  const before = daily.get(p.account, day);
  const gain: Record<Metric, number> = { played: 1, won: p.won ? 1 : 0, kills: Math.max(0, Math.floor(p.kills ?? 0)), xp: Math.max(0, Math.floor(p.xp ?? 0)) };
  for (const m of Object.keys(gain) as Metric[]) if (gain[m] > 0) daily.add(p.account, day, m, gain[m]);
  const after = daily.get(p.account, day);
  for (const c of challengesOn(day)) {
    if ((before[c.metric] ?? 0) < c.target && (after[c.metric] ?? 0) >= c.target) credit(coins, p.account, c.coins, 'prize', `daily-${day}-${c.id}`, now);
  }
}

export interface DailyView {
  day: string;
  items: { id: string; title: string; progress: number; target: number; coins: number; done: boolean }[];
  /** When the goals change (the next midnight, India time). */
  resetsAt: number;
}

export function dailyView(daily: DailyStore, id: string, now: number): DailyView {
  const day = dayOf(now);
  const got = daily.get(id, day);
  const nextMidnight = Math.floor((now + IST_MS) / 86_400_000 + 1) * 86_400_000 - IST_MS;
  return {
    day,
    resetsAt: nextMidnight,
    items: challengesOn(day).map((c) => ({ id: c.id, title: c.title, progress: Math.min(c.target, got[c.metric] ?? 0), target: c.target, coins: c.coins, done: (got[c.metric] ?? 0) >= c.target })),
  };
}

/* ───────── Login streak ───────── */

/** Coins for the Nth day in a row (20 a day more each day, at most 7 days' worth). */
export const streakCoins = (streak: number): number => Math.min(Math.max(1, streak), 7) * 20;

export interface StreakStore {
  get(id: string): { day: string; streak: number } | null;
  set(id: string, day: string, streak: number): void;
}

export class MemoryStreaks implements StreakStore {
  private rows = new Map<string, { day: string; streak: number }>();
  get(id: string) { return this.rows.get(id) ?? null; }
  set(id: string, day: string, streak: number) { this.rows.set(id, { day, streak }); }
}

export class SqlStreaks implements StreakStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS login_streak (account_id TEXT PRIMARY KEY, day TEXT NOT NULL, streak INTEGER NOT NULL)');
  }
  get(id: string) {
    const r = this.sql.exec('SELECT day, streak FROM login_streak WHERE account_id = ?', id).toArray()[0];
    return r ? { day: String(r.day), streak: Number(r.streak) } : null;
  }
  set(id: string, day: string, streak: number) {
    this.sql.exec('INSERT INTO login_streak (account_id, day, streak) VALUES (?, ?, ?) ON CONFLICT (account_id) DO UPDATE SET day = excluded.day, streak = excluded.streak', id, day, streak);
  }
}

export interface StreakResult {
  streak: number;
  /** True when this call counted today (first visit of the day). */
  claimedNow: boolean;
  /** Coins paid by this call (0 when it was already counted today). */
  coins: number;
}

/** The player opened the game today: counts the day, grows or restarts the streak, and pays the day's coins once. */
export function claimStreak(store: StreakStore, coins: CoinStore, id: string, now: number): StreakResult {
  const day = dayOf(now);
  const last = store.get(id);
  if (last?.day === day) return { streak: last.streak, claimedNow: false, coins: 0 };
  const streak = last && last.day === dayOf(now - 86_400_000) ? last.streak + 1 : 1;
  store.set(id, day, streak);
  const pay = streakCoins(streak);
  credit(coins, id, pay, 'prize', `streak-${day}`, now);
  return { streak, claimedNow: true, coins: pay };
}

/** The streak to show: it is over (0) once a whole day has been missed. */
export function streakNow(store: StreakStore, id: string, now: number): number {
  const last = store.get(id);
  return last && (last.day === dayOf(now) || last.day === dayOf(now - 86_400_000)) ? last.streak : 0;
}
