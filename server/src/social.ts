import type { AccountStore } from './accounts';

/**
 * Blocking, reporting and the small profile card other players see. Only signed-in players have these:
 * a guest has no account to block, report or show.
 * Blocking (light): it ends a friendship, stops friend requests and coin gifts or requests in both directions,
 * and the blocked player is never told. It does not keep two players out of the same room.
 */
export interface Block {
  blocker: string;
  blocked: string;
  at: number;
}
export interface Report {
  id: string;
  reporter: string;
  reported: string;
  reason: string;
  /** The room it happened in, when the report was sent from a game. */
  roomId: string;
  at: number;
}
export interface Stats {
  played: number;
  won: number;
  /** Experience points. Only ever goes up. */
  xp: number;
  /** Coins this player has killed, and coins of theirs that were killed (for the kill/death ratio). */
  kills: number;
  deaths: number;
}

export interface SocialStore {
  addBlock(b: Block): void;
  removeBlock(blocker: string, blocked: string): void;
  isBlocking(blocker: string, blocked: string): boolean;
  blocksBy(blocker: string): Block[];
  addReport(r: Report): void;
  reportsBy(reporter: string, since: number): Report[];
  allReports(limit: number): Report[];
  stats(id: string): Stats;
  addGame(id: string, won: boolean, xp?: number, kills?: number, deaths?: number): void;
}

export class MemorySocial implements SocialStore {
  private blocks = new Map<string, Block>();
  private reports: Report[] = [];
  private played = new Map<string, Stats>();
  addBlock(b: Block) { this.blocks.set(`${b.blocker}|${b.blocked}`, { ...b }); }
  removeBlock(x: string, y: string) { this.blocks.delete(`${x}|${y}`); }
  isBlocking(x: string, y: string) { return this.blocks.has(`${x}|${y}`); }
  blocksBy(x: string) { return [...this.blocks.values()].filter((b) => b.blocker === x); }
  addReport(r: Report) { this.reports.push({ ...r }); }
  reportsBy(x: string, since: number) { return this.reports.filter((r) => r.reporter === x && r.at >= since); }
  allReports(limit: number) { return [...this.reports].sort((a, b) => b.at - a.at).slice(0, limit); }
  stats(id: string) { return { ...(this.played.get(id) ?? { played: 0, won: 0, xp: 0, kills: 0, deaths: 0 }) }; }
  addGame(id: string, won: boolean, xp = 0, kills = 0, deaths = 0) {
    const s = this.played.get(id) ?? { played: 0, won: 0, xp: 0, kills: 0, deaths: 0 };
    this.played.set(id, { played: s.played + 1, won: s.won + (won ? 1 : 0), xp: s.xp + xp, kills: s.kills + kills, deaths: s.deaths + deaths });
  }
}

export class SqlSocial implements SocialStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS blocks (blocker TEXT NOT NULL, blocked TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (blocker, blocked))');
    sql.exec('CREATE TABLE IF NOT EXISTS player_reports (id TEXT PRIMARY KEY, reporter TEXT NOT NULL, reported TEXT NOT NULL, reason TEXT NOT NULL, room_id TEXT NOT NULL, at INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS player_stats (account_id TEXT PRIMARY KEY, played INTEGER NOT NULL, won INTEGER NOT NULL)');
    if (!sql.exec('PRAGMA table_info(player_stats)').toArray().some((c) => c.name === 'xp')) sql.exec('ALTER TABLE player_stats ADD COLUMN xp INTEGER NOT NULL DEFAULT 0');
    for (const col of ['kills', 'deaths']) if (!sql.exec('PRAGMA table_info(player_stats)').toArray().some((c) => c.name === col)) sql.exec(`ALTER TABLE player_stats ADD COLUMN ${col} INTEGER NOT NULL DEFAULT 0`);
  }
  addBlock(b: Block) {
    this.sql.exec('INSERT OR REPLACE INTO blocks (blocker, blocked, at) VALUES (?, ?, ?)', b.blocker, b.blocked, b.at);
  }
  removeBlock(x: string, y: string) {
    this.sql.exec('DELETE FROM blocks WHERE blocker = ? AND blocked = ?', x, y);
  }
  isBlocking(x: string, y: string) {
    return this.sql.exec('SELECT 1 AS one FROM blocks WHERE blocker = ? AND blocked = ?', x, y).toArray().length > 0;
  }
  blocksBy(x: string) {
    return this.sql.exec('SELECT * FROM blocks WHERE blocker = ?', x).toArray().map((r) => ({ blocker: r.blocker as string, blocked: r.blocked as string, at: Number(r.at) }));
  }
  private toReport(r: Record<string, unknown>): Report {
    return { id: r.id as string, reporter: r.reporter as string, reported: r.reported as string, reason: r.reason as string, roomId: r.room_id as string, at: Number(r.at) };
  }
  addReport(r: Report) {
    this.sql.exec('INSERT INTO player_reports (id, reporter, reported, reason, room_id, at) VALUES (?, ?, ?, ?, ?, ?)', r.id, r.reporter, r.reported, r.reason, r.roomId, r.at);
  }
  reportsBy(x: string, since: number) {
    return this.sql.exec('SELECT * FROM player_reports WHERE reporter = ? AND at >= ?', x, since).toArray().map((r) => this.toReport(r));
  }
  allReports(limit: number) {
    return this.sql.exec('SELECT * FROM player_reports ORDER BY at DESC LIMIT ?', limit).toArray().map((r) => this.toReport(r));
  }
  stats(id: string) {
    const r = this.sql.exec('SELECT played, won, xp, kills, deaths FROM player_stats WHERE account_id = ?', id).toArray()[0];
    return r ? { played: Number(r.played), won: Number(r.won), xp: Number(r.xp), kills: Number(r.kills), deaths: Number(r.deaths) } : { played: 0, won: 0, xp: 0, kills: 0, deaths: 0 };
  }
  addGame(id: string, won: boolean, xp = 0, kills = 0, deaths = 0) {
    this.sql.exec(
      'INSERT INTO player_stats (account_id, played, won, xp, kills, deaths) VALUES (?, 1, ?, ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET played = played + 1, won = won + excluded.won, xp = xp + excluded.xp, kills = kills + excluded.kills, deaths = deaths + excluded.deaths',
      id,
      won ? 1 : 0,
      xp,
      kills,
      deaths,
    );
  }
}

/* ───────── What the app sees ───────── */

export interface ProfileCard {
  /** The profile picture (a small data URL), if the player set one. */
  avatar?: string | null;
  username: string;
  displayName: string;
  coins: number;
  played: number;
  won: number;
  xp: number;
  kills: number;
  deaths: number;
  relation: 'none' | 'friend' | 'sent' | 'received';
  blocked: boolean;
}
type Done<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export const REPORT_REASONS = ['cheating', 'abuse', 'spam', 'other'] as const;
const REPORTS_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/** True when either player has blocked the other. */
export function eitherBlocks(s: SocialStore | undefined, x: string, y: string): boolean {
  return !!s && (s.isBlocking(x, y) || s.isBlocking(y, x));
}

export interface SocialCtx {
  accounts: AccountStore;
  social: SocialStore;
  /** Ends a friendship and drops waiting coin requests between two players. */
  unfriend: (me: string, other: string) => void;
  coins: (id: string) => number;
  relation: (me: string, other: string) => ProfileCard['relation'];
}

function playerId(c: SocialCtx, username: unknown): string | null {
  const name = typeof username === 'string' ? username.trim().toLowerCase() : '';
  // A player without a username (Google sign-in) is named by account id.
  const row = name ? (/^u_[a-f0-9]{24}$/.test(name) ? c.accounts.byId(name) : c.accounts.byUsername(name)) : null;
  if (!row && name === 'admin') return 'admin'; // the owner, shown in rooms as "admin"
  return row && row.role === 'user' ? row.id : null;
}

export function blockPlayer(c: SocialCtx, me: string, username: unknown, now: number): Done {
  const other = playerId(c, username);
  if (!other) return { ok: false, error: 'No player has that username.' };
  if (other === me) return { ok: false, error: 'That is you.' };
  c.social.addBlock({ blocker: me, blocked: other, at: now });
  c.unfriend(me, other);
  return { ok: true };
}

export function unblockPlayer(c: SocialCtx, me: string, username: unknown): Done {
  const other = playerId(c, username);
  if (!other) return { ok: false, error: 'No player has that username.' };
  c.social.removeBlock(me, other);
  return { ok: true };
}

/** The players I have blocked, for the list in settings. */
export function blockedList(c: SocialCtx, me: string): { username: string; displayName: string }[] {
  return c.social
    .blocksBy(me)
    .flatMap((b) => {
      const row = c.accounts.byId(b.blocked);
      return row?.username ? [{ username: row.username, displayName: row.displayName }] : [];
    });
}

export function reportPlayer(c: SocialCtx, me: string, username: unknown, reason: unknown, roomId: unknown, id: string, now: number): Done {
  const other = playerId(c, username);
  if (!other) return { ok: false, error: 'No player has that username.' };
  if (other === me) return { ok: false, error: 'That is you.' };
  const why = REPORT_REASONS.find((r) => r === reason);
  if (!why) return { ok: false, error: 'Choose a reason.' };
  if (c.social.reportsBy(me, now - DAY_MS).length >= REPORTS_PER_DAY) return { ok: false, error: 'You have sent enough reports for today.' };
  c.social.addReport({ id, reporter: me, reported: other, reason: why, roomId: typeof roomId === 'string' ? roomId.slice(0, 12) : '', at: now });
  return { ok: true };
}

/** The small card shown when a player taps an opponent's name. A player who blocked me is shown as not found. */
export function profileCard(c: SocialCtx, me: string, username: unknown): Done<{ card: ProfileCard }> {
  const other = playerId(c, username);
  if (!other) return { ok: false, error: 'No player has that username.' };
  if (c.social.isBlocking(other, me)) return { ok: false, error: 'No player has that username.' };
  const row = c.accounts.byId(other)!;
  const stats = c.social.stats(other);
  return {
    ok: true,
    card: {
      username: row.username ?? row.id,
      displayName: row.displayName,
      avatar: row.avatar ?? null,
      coins: c.coins(other),
      played: stats.played,
      won: stats.won,
      xp: stats.xp,
      kills: stats.kills,
      deaths: stats.deaths,
      relation: c.relation(me, other),
      blocked: c.social.isBlocking(me, other),
    },
  };
}

/** A finished game: counts a game for each signed-in player in it, and a win for those who won. */
export function recordGame(s: SocialStore, players: { account: string; won: boolean; xp?: number; kills?: number; deaths?: number }[]): void {
  const n = (v: number | undefined, max: number) => Math.max(0, Math.min(max, Math.floor(v ?? 0)));
  for (const p of players) s.addGame(p.account, p.won, n(p.xp, 300), n(p.kills, 100), n(p.deaths, 100));
}
