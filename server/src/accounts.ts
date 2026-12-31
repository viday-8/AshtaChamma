import { SqlBroadcast, activeBroadcast, broadcastEnd, cleanBroadcast } from './broadcast';
import { SqlBoost, boostAt, boostEnd, boosted } from './boost';
import { SqlDaily, SqlStreaks, claimStreak, dailyView, streakNow, recordDaily, type DailyStore } from './daily';
import { InviteBook, PresenceBook, cleanActivity } from './friendPresence';
import { LEVEL_UP_COINS, levelOf } from '../../src/game/xp';
import { recordGame, SqlSocial, blockPlayer, blockedList, profileCard, reportPlayer, unblockPlayer, type SocialCtx, type SocialStore } from './social';
import { SqlFriends, adminAddFriend, answerAsk, answerFriend, askCoins, cancelAsk, friendsView, removeFriend, requestFriend, searchPlayers, sendCoins, type FriendStore } from './friends';
import { SqlCoins, claimInvite, credit, debit, getBalance, type CoinStore } from './coins';
import { AVATAR_MAX_CHARS, DISPLAY_NAME_MAX, type Account, type HistoryItem, type ProfilePatch } from '../../src/net/accountTypes';
import type { PlayerSummary } from '../../src/net/telemetryTypes';
import { CATALOG_KINDS, FAVOURITE_MAX, NO_FAVOURITES, type CatalogKind, type Favourites } from '../../src/net/catalogTypes';

/* ───────── Checking what a player sends ───────── */

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}$/;
const AVATAR = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_HISTORY = 200;

const USERNAME = /^[a-z0-9_.]{3,20}$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** A username: 3 to 20 letters, numbers, dots or underscores. Kept in lower case, so "Asha" and "asha" are one name. */
export function cleanUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim().toLowerCase();
  return USERNAME.test(name) ? name : null;
}

export function passwordProblem(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length < PASSWORD_MIN) return `Choose a password of at least ${PASSWORD_MIN} characters.`;
  if (raw.length > PASSWORD_MAX) return 'That password is too long.';
  return null;
}

/** A display name: letters, numbers and ordinary punctuation, one line, at most 24 characters. */
export function cleanDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const name = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, DISPLAY_NAME_MAX);
  return name.length >= 1 ? name : null;
}

export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 120 && EMAIL.test(email) ? email : null;
}

export function validatePatch(raw: unknown): { ok: true; patch: ProfilePatch } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Nothing to save.' };
  const r = raw as Record<string, unknown>;
  const patch: ProfilePatch = {};
  if ('displayName' in r) {
    const name = cleanDisplayName(r.displayName);
    if (!name) return { ok: false, error: 'Choose a display name (1 to 24 characters).' };
    patch.displayName = name;
  }
  if ('avatar' in r) {
    if (r.avatar === null || r.avatar === '') patch.avatar = null;
    else if (typeof r.avatar === 'string' && r.avatar.length <= AVATAR_MAX_CHARS && AVATAR.test(r.avatar)) patch.avatar = r.avatar;
    else return { ok: false, error: 'That picture is not usable. Choose a smaller one.' };
  }
  if ('contactEmail' in r) {
    if (r.contactEmail === null || r.contactEmail === '') patch.contactEmail = null;
    else {
      const email = cleanEmail(r.contactEmail);
      if (!email) return { ok: false, error: 'That email address does not look right.' };
      patch.contactEmail = email;
    }
  }
  if ('language' in r) {
    if (r.language === null || r.language === '') patch.language = null;
    else if (r.language === 'en' || r.language === 'te' || r.language === 'hi') patch.language = r.language;
    else return { ok: false, error: 'Choose English, Telugu or Hindi.' };
  }
  return { ok: true, patch };
}

export function validateHistoryItem(raw: unknown): HistoryItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const h = raw as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const id = text(h.id, 60);
  const finishedAt = text(h.finishedAt, 40);
  const winnerName = text(h.winnerName, 40);
  if (!id || !finishedAt || !Array.isArray(h.seatNames) || !Array.isArray(h.captures)) return null;
  if (h.mode !== 'local' && h.mode !== 'online') return null;
  const turns = Number(h.turns);
  if (!Number.isFinite(turns) || turns < 0 || turns > 100_000) return null;
  const seconds = Number(h.seconds);
  const hasSeconds = h.seconds !== undefined && Number.isFinite(seconds) && seconds >= 0 && seconds <= 86_400;
  return {
    id,
    finishedAt,
    winnerName,
    seatNames: h.seatNames.slice(0, 8).map((n) => text(n, 40)),
    captures: h.captures.slice(0, 8).map((n) => (Number.isFinite(Number(n)) ? Math.max(0, Math.min(999, Number(n))) : 0)),
    turns,
    ...(hasSeconds ? { seconds: Math.round(seconds) } : {}),
    mode: h.mode,
  };
}

/* ───────── Where accounts are kept ───────── */

interface Row {
  id: string;
  role: 'admin' | 'user';
  /** The name this account signs in with, if it has a password (lower case). */
  username: string | null;
  passwordHash: string | null;
  email: string | null;
  contactEmail: string | null;
  /** The player's default language (en, te or hi), if they chose one. */
  language?: string | null;
  displayName: string;
  avatar: string | null;
  loginName: string;
  createdAt: number;
}

export interface AccountStore {
  byId(id: string): Row | null;
  byEmail(email: string): Row | null;
  byUsername(username: string): Row | null;
  /** Player accounts whose username starts with this text (already lower case, letters/digits/dot/underscore), A to Z. */
  searchUsernames(prefix: string, limit: number): Row[];
  insert(row: Row): void;
  update(id: string, patch: Partial<Omit<Row, 'id' | 'role' | 'createdAt'>>): void;
  remove(id: string): void;
  addHistory(id: string, item: HistoryItem): void;
  history(id: string): HistoryItem[];
  /** Every player account (not the admin). */
  users(): Row[];
  /** The emojis, phrases and clips this player marked as favourites (at most FAVOURITE_MAX of each kind). */
  favourites(id: string): Favourites;
  setFavourites(id: string, kind: CatalogKind, ids: string[]): void;
  /** The game-screen layouts this player saved (JSON text), or null when they have none. */
  layouts(id: string): string | null;
  setLayouts(id: string, json: string): void;
}

/** Longest layout text kept per account. */
export const LAYOUTS_MAX_CHARS = 16000;

/** A layouts value as the player sent it: an object with only `choice` and `custom`, of a sane size. Returns its JSON, or null. */
export function cleanLayouts(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { choice, custom, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  for (const part of [choice, custom]) if (part !== undefined && (!part || typeof part !== 'object' || Array.isArray(part))) return null;
  const json = JSON.stringify({ ...(choice ? { choice } : {}), ...(custom ? { custom } : {}) });
  return json.length <= LAYOUTS_MAX_CHARS ? json : null;
}

/** A list of favourite ids as the player sent it: text ids only, no repeats, at most FAVOURITE_MAX. */
export function cleanFavouriteIds(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const ids = raw.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 40);
  return [...new Set(ids)].slice(0, FAVOURITE_MAX);
}

export class MemoryAccounts implements AccountStore {
  private rows = new Map<string, Row>();
  private hist = new Map<string, HistoryItem[]>();
  private favs = new Map<string, Favourites>();
  private lay = new Map<string, string>();
  layouts(id: string) {
    return this.lay.get(id) ?? null;
  }
  setLayouts(id: string, json: string) {
    this.lay.set(id, json);
  }
  favourites(id: string): Favourites {
    return this.favs.get(id) ?? { ...NO_FAVOURITES };
  }
  setFavourites(id: string, kind: CatalogKind, ids: string[]) {
    this.favs.set(id, { ...this.favourites(id), [kind]: ids });
  }
  byId(id: string) {
    return this.rows.get(id) ?? null;
  }
  byEmail(email: string) {
    return [...this.rows.values()].find((r) => r.email === email) ?? null;
  }
  byUsername(username: string) {
    return [...this.rows.values()].find((r) => r.username === username) ?? null;
  }
  searchUsernames(prefix: string, limit: number) {
    return [...this.rows.values()].filter((r) => r.role === 'user' && r.username?.startsWith(prefix)).sort((a, b) => (a.username! < b.username! ? -1 : 1)).slice(0, limit);
  }
  insert(row: Row) {
    this.rows.set(row.id, row);
  }
  update(id: string, patch: Partial<Row>) {
    const row = this.rows.get(id);
    if (row) Object.assign(row, patch);
  }
  remove(id: string) {
    this.rows.delete(id);
    this.hist.delete(id);
    this.favs.delete(id);
    this.lay.delete(id);
  }
  addHistory(id: string, item: HistoryItem) {
    const list = this.hist.get(id) ?? [];
    if (list.some((h) => h.id === item.id)) return;
    list.unshift(item);
    this.hist.set(id, list.slice(0, MAX_HISTORY));
  }
  history(id: string) {
    return this.hist.get(id) ?? [];
  }
  users() {
    return [...this.rows.values()].filter((r) => r.role === 'user');
  }
}

export function toAccount(row: Row): Account {
  return {
    id: row.id,
    role: row.role,
    displayName: row.displayName,
    avatar: row.avatar,
    contactEmail: row.contactEmail,
    language: row.language === 'en' || row.language === 'te' || row.language === 'hi' ? row.language : null,
    googleEmail: row.email,
    loginName: row.username ?? row.loginName,
    createdAt: row.createdAt,
  };
}

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `u_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/* ───────── What can be done with accounts ───────── */

/** Signs in with a Google-confirmed email: opens the account with that email, or makes a new one. */
export function signInWithGoogle(store: AccountStore, email: string, now: number): Account {
  const found = store.byEmail(email);
  if (found) return toAccount(found);
  const row: Row = { id: newId(), role: 'user', username: null, passwordHash: null, email, contactEmail: null, displayName: 'Player', avatar: null, loginName: 'Google', createdAt: now };
  store.insert(row);
  return toAccount(row);
}

/** Creates an account with a username and password (the password arrives already hashed). */
export function registerUser(
  store: AccountStore,
  input: { username: unknown; passwordHash: string; displayName: unknown; contactEmail: unknown },
  now: number,
): { ok: true; account: Account } | { ok: false; error: string } {
  const username = cleanUsername(input.username);
  if (!username) return { ok: false, error: 'A username is 3 to 20 letters, numbers, dots or underscores.' };
  if (store.byUsername(username)) return { ok: false, error: 'That username is taken. Try another one.' };
  const displayName = cleanDisplayName(input.displayName) ?? username;
  let contactEmail: string | null = null;
  if (typeof input.contactEmail === 'string' && input.contactEmail.trim()) {
    contactEmail = cleanEmail(input.contactEmail);
    if (!contactEmail) return { ok: false, error: 'That email address does not look right.' };
  }
  const row: Row = { id: newId(), role: 'user', username, passwordHash: input.passwordHash, email: null, contactEmail, displayName, avatar: null, loginName: username, createdAt: now };
  store.insert(row);
  return { ok: true, account: toAccount(row) };
}

/** What the Worker needs to check a username and password: the account and its stored password hash. */
export function credentialsFor(store: AccountStore, username: unknown): { account: Account; passwordHash: string } | null {
  const name = cleanUsername(username);
  const row = name ? store.byUsername(name) : null;
  return row && row.passwordHash ? { account: toAccount(row), passwordHash: row.passwordHash } : null;
}

/** Makes sure the admin has an account record, for the profile (the password stays in the server secrets). */
export function ensureAdmin(store: AccountStore, username: string, now: number): Account {
  const found = store.byId('admin');
  if (found) {
    if (found.loginName !== username) store.update('admin', { loginName: username });
    return toAccount(store.byId('admin')!);
  }
  const row: Row = { id: 'admin', role: 'admin', username: null, passwordHash: null, email: null, contactEmail: null, displayName: username, avatar: null, loginName: username, createdAt: now };
  store.insert(row);
  return toAccount(row);
}

export function getAccount(store: AccountStore, id: string): Account | null {
  const row = store.byId(id);
  return row ? toAccount(row) : null;
}

export function updateProfile(store: AccountStore, id: string, patch: ProfilePatch): Account | null {
  if (!store.byId(id)) return null;
  store.update(id, patch);
  return toAccount(store.byId(id)!);
}

/** Links a Google email to an account (the admin can do this later). One email belongs to one account. */
export function linkGoogle(store: AccountStore, id: string, email: string): { ok: true; account: Account } | { ok: false; error: string } {
  if (!store.byId(id)) return { ok: false, error: 'Account not found.' };
  const other = store.byEmail(email);
  if (other && other.id !== id) return { ok: false, error: 'That Google account is already used by another account.' };
  store.update(id, { email });
  return { ok: true, account: toAccount(store.byId(id)!) };
}

/** Deletes a player's account and history. The admin account cannot be deleted this way. */
export function deleteAccount(store: AccountStore, id: string): boolean {
  const row = store.byId(id);
  if (!row || row.role === 'admin') return false;
  store.remove(id);
  return true;
}

/* ───────── What the admin sees about players ───────── */

/** Registered players with how many games they played and for how long. Newest accounts first. */
export function playerList(store: AccountStore, social?: SocialStore): PlayerSummary[] {
  return store.users().map((row) => {
    const games = store.history(row.id);
    const stats = social?.stats(row.id) ?? { played: 0, won: 0, xp: 0 };
    const last = games.reduce((t, g) => Math.max(t, Date.parse(g.finishedAt) || 0), 0);
    return {
      id: row.id,
      displayName: row.displayName,
      loginName: row.username ?? row.loginName,
      method: row.username ? ('username' as const) : ('google' as const),
      createdAt: row.createdAt,
      gamesPlayed: games.length,
      totalSeconds: games.reduce((n, g) => n + (g.seconds ?? 0), 0),
      lastPlayedAt: last || null,
      emails: [...new Set([row.email, row.contactEmail].filter((e): e is string => !!e))],
      // Filled in by the Worker from the usage records.
      playSeconds: 0,
      lastSeenAt: null,
      xp: stats.xp,
      level: levelOf(stats.xp),
      won: stats.won,
    };
  });
}

/** How many players registered, by how they sign in, and how many are new since `since`. */
export function registrationStats(store: AccountStore, since: number, until: number = Number.MAX_SAFE_INTEGER): { total: number; google: number; username: number; newInRange: number } {
  const users = store.users();
  return {
    total: users.length,
    google: users.filter((u) => !u.username).length,
    username: users.filter((u) => !!u.username).length,
    newInRange: users.filter((u) => u.createdAt >= since && u.createdAt <= until).length,
  };
}

/** Level-up coins for XP that moved a player from `before` to their current XP. */
/** Practice games (against bots) report their own XP: at most this much a game, and not closer together than this. */
const PRACTICE_XP_CAP = 150;
const PRACTICE_GAP_MS = 45_000;

function payLevels(social: SocialStore, coins: CoinStore, id: string, before: number, now: number): void {
  const to = levelOf(social.stats(id).xp);
  for (let level = levelOf(before) + 1; level <= to; level += 1) credit(coins, id, LEVEL_UP_COINS, 'level', `level-${level}`, now);
}

/** Counts a finished game and pays 500 coins for every level a player reached. The reference names the level, so a repeat never pays twice. */
export function recordGameWithRewards(social: SocialStore, coins: CoinStore, list: { account: string; won: boolean; xp?: number; kills?: number; deaths?: number }[], now: number, daily?: DailyStore): void {
  const before = new Map(list.map((p) => [p.account, social.stats(p.account).xp]));
  recordGame(social, list);
  for (const p of list) {
    payLevels(social, coins, p.account, before.get(p.account) ?? 0, now);
    if (daily) recordDaily(daily, coins, p, now);
  }
}

/* ───────── The Durable Object ───────── */

class SqlAccounts implements AccountStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, role TEXT NOT NULL, email TEXT UNIQUE, contact_email TEXT, display_name TEXT NOT NULL, avatar TEXT, login_name TEXT NOT NULL, created_at INTEGER NOT NULL)`);
    // Accounts made before usernames existed get the two new columns.
    for (const column of ['username TEXT', 'password_hash TEXT', 'language TEXT']) {
      try {
        sql.exec(`ALTER TABLE accounts ADD COLUMN ${column}`);
      } catch {
        // Already there.
      }
    }
    sql.exec(`CREATE UNIQUE INDEX IF NOT EXISTS accounts_username ON accounts (username)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS favourites (account_id TEXT NOT NULL, kind TEXT NOT NULL, item_id TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (account_id, kind, item_id))`);
    sql.exec(`CREATE TABLE IF NOT EXISTS layouts (account_id TEXT PRIMARY KEY, body TEXT NOT NULL)`);
    sql.exec(`CREATE TABLE IF NOT EXISTS history (account_id TEXT NOT NULL, entry_id TEXT NOT NULL, ts INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (account_id, entry_id))`);
  }

  private toRow(r: Record<string, unknown>): Row {
    return {
      id: r.id as string,
      role: r.role as Row['role'],
      username: (r.username as string | null) ?? null,
      passwordHash: (r.password_hash as string | null) ?? null,
      email: (r.email as string | null) ?? null,
      contactEmail: (r.contact_email as string | null) ?? null,
      language: (r.language as string | null) ?? null,
      displayName: r.display_name as string,
      avatar: (r.avatar as string | null) ?? null,
      loginName: r.login_name as string,
      createdAt: r.created_at as number,
    };
  }

  byId(id: string) {
    const r = this.sql.exec('SELECT * FROM accounts WHERE id = ?', id).toArray()[0];
    return r ? this.toRow(r) : null;
  }
  byEmail(email: string) {
    const r = this.sql.exec('SELECT * FROM accounts WHERE email = ?', email).toArray()[0];
    return r ? this.toRow(r) : null;
  }
  byUsername(username: string) {
    const r = this.sql.exec('SELECT * FROM accounts WHERE username = ?', username).toArray()[0];
    return r ? this.toRow(r) : null;
  }
  searchUsernames(prefix: string, limit: number) {
    const like = `${prefix.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    return this.sql.exec("SELECT * FROM accounts WHERE role = 'user' AND username LIKE ? ESCAPE '\\' ORDER BY username LIMIT ?", like, limit).toArray().map((r) => this.toRow(r));
  }
  insert(row: Row) {
    this.sql.exec('INSERT INTO accounts (id, role, email, contact_email, display_name, avatar, login_name, created_at, username, password_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', row.id, row.role, row.email, row.contactEmail, row.displayName, row.avatar, row.loginName, row.createdAt, row.username, row.passwordHash);
  }
  update(id: string, patch: Partial<Row>) {
    const cols: Record<string, string> = { email: 'email', contactEmail: 'contact_email', language: 'language', displayName: 'display_name', avatar: 'avatar', loginName: 'login_name' };
    for (const [key, value] of Object.entries(patch)) {
      const col = cols[key];
      if (col) this.sql.exec(`UPDATE accounts SET ${col} = ? WHERE id = ?`, value ?? null, id);
    }
  }
  favourites(id: string): Favourites {
    const out: Favourites = { emoji: [], phrase: [], voice: [] };
    for (const r of this.sql.exec('SELECT kind, item_id FROM favourites WHERE account_id = ? ORDER BY position', id).toArray()) {
      const kind = r.kind as CatalogKind;
      if (CATALOG_KINDS.includes(kind)) out[kind].push(r.item_id as string);
    }
    return out;
  }
  setFavourites(id: string, kind: CatalogKind, ids: string[]) {
    this.sql.exec('DELETE FROM favourites WHERE account_id = ? AND kind = ?', id, kind);
    ids.forEach((itemId, position) => this.sql.exec('INSERT INTO favourites (account_id, kind, item_id, position) VALUES (?, ?, ?, ?)', id, kind, itemId, position));
  }
  layouts(id: string): string | null {
    const row = this.sql.exec('SELECT body FROM layouts WHERE account_id = ?', id).toArray()[0];
    return row ? (row.body as string) : null;
  }
  setLayouts(id: string, json: string) {
    this.sql.exec('INSERT INTO layouts (account_id, body) VALUES (?, ?) ON CONFLICT(account_id) DO UPDATE SET body = excluded.body', id, json);
  }
  remove(id: string) {
    this.sql.exec('DELETE FROM favourites WHERE account_id = ?', id);
    this.sql.exec('DELETE FROM layouts WHERE account_id = ?', id);
    this.sql.exec('DELETE FROM history WHERE account_id = ?', id);
    this.sql.exec('DELETE FROM accounts WHERE id = ?', id);
  }
  addHistory(id: string, item: HistoryItem) {
    this.sql.exec('INSERT OR IGNORE INTO history (account_id, entry_id, ts, body) VALUES (?, ?, ?, ?)', id, item.id, Date.parse(item.finishedAt) || Date.now(), JSON.stringify(item));
    this.sql.exec(`DELETE FROM history WHERE account_id = ? AND entry_id NOT IN (SELECT entry_id FROM history WHERE account_id = ? ORDER BY ts DESC LIMIT ${MAX_HISTORY})`, id, id);
  }
  users() {
    return this.sql
      .exec("SELECT * FROM accounts WHERE role = 'user' ORDER BY created_at DESC")
      .toArray()
      .map((r) => this.toRow(r));
  }
  history(id: string) {
    return this.sql
      .exec('SELECT body FROM history WHERE account_id = ? ORDER BY ts DESC', id)
      .toArray()
      .map((r) => JSON.parse(r.body as string) as HistoryItem);
  }
}

/**
 * One Durable Object keeps every account and its game history. The Worker checks who is asking
 * (from the signed token) before it calls this, so the object only ever acts on the asker's own id.
 */
/** A room that has not reported for this long is no longer listed. */
export const ROOM_LIST_TTL_MS = 6 * 60_000;

export class Accounts {
  private store: AccountStore;
  private coins: CoinStore;
  private friends: FriendStore;
  private social: SocialStore;
  private daily: SqlDaily;
  private streaks: SqlStreaks;
  private boostStore: SqlBoost;
  private broadcastStore: SqlBroadcast;
  private lastPractice = new Map<string, number>();
  private book = new PresenceBook();
  private invites = new InviteBook();
  private sql: SqlStorage;
  /** When each player's "last seen" was last written (at most once a minute per player). */
  private seenWritten = new Map<string, number>();

  constructor(ctx: DurableObjectState) {
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS last_seen (id TEXT PRIMARY KEY, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS room_list (code TEXT PRIMARY KEY, body TEXT NOT NULL, at INTEGER NOT NULL)');
    this.store = new SqlAccounts(ctx.storage.sql);
    this.coins = new SqlCoins(ctx.storage.sql);
    this.friends = new SqlFriends(ctx.storage.sql);
    this.social = new SqlSocial(ctx.storage.sql);
    this.daily = new SqlDaily(ctx.storage.sql);
    this.streaks = new SqlStreaks(ctx.storage.sql);
    this.boostStore = new SqlBoost(ctx.storage.sql);
    this.broadcastStore = new SqlBroadcast(ctx.storage.sql);
  }

  async fetch(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const now = Date.now();
    const op = body?.op;
    const id = typeof body?.id === 'string' ? body.id : '';

    // Play coins (the worker has already checked who is asking; a browser never calls these directly).
    if (id && (op === 'coins' || op === 'coinDebit' || op === 'coinCredit' || op === 'coinInvite')) {
      const amount = Number(body?.amount);
      const ref = typeof body?.ref === 'string' ? body.ref.slice(0, 120) : '';
      if (op === 'coins') return Response.json({ balance: getBalance(this.coins, id, now) });
      if (op === 'coinInvite') return Response.json(claimInvite(this.coins, id, now));
      if (!ref) return Response.json({ ok: false, error: 'Missing reference.' }, { status: 400 });
      if (op === 'coinDebit') return Response.json(debit(this.coins, id, amount, ref, now));
      const kind = body?.kind === 'prize' ? 'prize' : 'refund';
      return Response.json(credit(this.coins, id, amount, kind, ref, now));
    }

    // The room server asks who an account is (their public username), and reports a finished game.
    if (op === 'who' && id) {
      const row = this.store.byId(id);
      // A Google account has no username (""): it is still a signed-in player, who earns XP and can be looked at by id.
      // The owner (admin) earns XP and levels up too: known in a room as "admin".
      return Response.json({ username: row?.role === 'user' ? (row.username ?? '') : row?.role === 'admin' ? 'admin' : null });
    }
    if (op === 'f:gameDone' && Array.isArray(body?.players)) {
      const list = (body.players as { account?: unknown; won?: unknown; xp?: unknown; kills?: unknown; deaths?: unknown }[]).flatMap((p) => (typeof p.account === 'string' && /^(u_[a-f0-9]{24}|admin)$/.test(p.account) ? [{ account: p.account, won: p.won === true, xp: Number(p.xp) || 0, kills: Number(p.kills) || 0, deaths: Number(p.deaths) || 0 }] : []));
      const mult = boostAt(this.boostStore.until(), now).multiplier;
      recordGameWithRewards(this.social, this.coins, list.map((p) => ({ ...p, xp: boosted(p.xp, mult) })), now, this.daily);
      return Response.json({ ok: true });
    }

    // Friends and coin requests (the worker only sends the id of the signed-in player).
    if (id && typeof op === 'string' && op.startsWith('f:')) {
      const c = { accounts: this.store, friends: this.friends, coins: this.coins, social: this.social };
      const sc: SocialCtx = {
        accounts: this.store,
        social: this.social,
        unfriend: (me, other) => { removeFriend(c, me, this.store.byId(other)?.username ?? ''); this.invites.dropBetween(me, other); },
        coins: (who) => getBalance(this.coins, who, now),
        relation: (me, other) => {
          const l = this.friends.link(me, other);
          return !l ? 'none' : l.status === 'accepted' ? 'friend' : l.requester === me ? 'sent' : 'received';
        },
      };
      const statusOf = (rowId: string | undefined) => {
        const status = rowId ? this.book.statusOf(rowId, now) : 'offline';
        const seen = rowId && status === 'offline' ? this.sql.exec('SELECT at FROM last_seen WHERE id = ?', rowId).toArray()[0] : undefined;
        const room = rowId ? this.book.roomOf(rowId, now) : undefined;
        return { status, ...(seen ? { lastSeen: Number(seen.at) } : {}), ...(room ? { room } : {}) };
      };
      // The admin sees every signed-in player as a friend (no requests to send or accept; the players never see the admin).
      if (id === 'admin' && op === 'f:list') {
        const friends = this.store.users().flatMap((u) => (u.role === 'user' ? [{ username: u.username ?? u.id, displayName: u.displayName, added: this.friends.link('admin', u.id)?.status === 'accepted', ...statusOf(u.id) }] : []));
        return Response.json({ friends, incoming: [], outgoing: [], asksToMe: [], myAsks: [], sentToday: 0, cap: 0 });
      }
      // The admin adds a player as a friend (accepted at once) or takes them off the list of added friends.
      if (id === 'admin' && op === 'f:request') { const r = adminAddFriend(c, body?.username, now); return Response.json(r, { status: r.ok ? 200 : 400 }); }
      if (id === 'admin' && op === 'f:remove') { const row = this.store.byUsername(typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''); if (row) this.friends.deleteLink('admin', row.id); return Response.json({ ok: true }); }
      // The admin is not a player: only the list, search, adding friends and sending coins. Everything else here is for players.
      if (id === 'admin' && op !== 'f:search' && op !== 'f:send' && op !== 'f:profile') return Response.json({ error: 'Not for the admin account.' }, { status: 400 });
      const ref = typeof body?.ref === 'string' ? body.ref.slice(0, 80) : crypto.randomUUID();
      const answer = body?.accept === true;
      const reply = (r: { ok: boolean }) => Response.json(r, { status: r.ok ? 200 : 400 });
      if (op === 'f:block') return reply(blockPlayer(sc, id, body?.username, now));
      if (op === 'f:unblock') return reply(unblockPlayer(sc, id, body?.username));
      if (op === 'f:blocked') return Response.json(blockedList(sc, id));
      if (op === 'f:report') return reply(reportPlayer(sc, id, body?.username, body?.reason, body?.roomId, crypto.randomUUID(), now));
      if (op === 'f:profile') { const r = profileCard(sc, id, body?.username); return Response.json(r.ok ? r.card : r, { status: r.ok ? 200 : 404 }); }
      if (op === 'f:search') return Response.json(searchPlayers(c, id, body?.q));
      if (op === 'f:beat') {
        const state = cleanActivity(body?.state);
        if (!state) return Response.json({ error: 'Bad status.' }, { status: 400 });
        const hidden = body?.hidden === true;
        this.book.beat(id, state, hidden, now, typeof body?.room === 'string' && /^[A-Z2-9]{6}$/.test(body.room) ? body.room : undefined);
        // "Last seen" is kept for friends' lists; a player who appears offline leaves none.
        if (hidden) {
          if (this.seenWritten.get(id) !== -1) {
            this.seenWritten.set(id, -1);
            this.sql.exec('DELETE FROM last_seen WHERE id = ?', id);
          }
        } else if (now - (this.seenWritten.get(id) ?? 0) > 60_000) {
          this.seenWritten.set(id, now);
          this.sql.exec('INSERT OR REPLACE INTO last_seen (id, at) VALUES (?, ?)', id, now);
        }
        // The same call brings back the invitations waiting for this player.
        const waiting = this.invites.waitingFor(id, now).flatMap((i) => {
          const from = this.store.byId(i.from);
          return from?.username ? [{ id: i.id, roomId: i.roomId, username: from.username, displayName: from.displayName, at: i.at }] : [];
        });
        return Response.json({ ok: true, invites: waiting });
      }
      if (op === 'f:invite') {
        // Ask friends who are online to join a room. Friends only, never across a block, and only those in the game now.
        const roomId = typeof body?.roomId === 'string' && /^[A-Z2-9]{6}(:[A-Z2-9]{6})?$/.test(body.roomId) ? body.roomId : null;
        const names = Array.isArray(body?.usernames) ? (body.usernames as unknown[]).slice(0, 8) : [];
        if (!roomId || names.length === 0) return Response.json({ ok: false, error: 'Choose a friend to invite.' }, { status: 400 });
        let sent = 0;
        for (const n of names) {
          const row = typeof n === 'string' ? this.store.byUsername(n.trim().toLowerCase()) : null;
          if (!row || row.role !== 'user' || this.friends.link(id, row.id)?.status !== 'accepted') continue;
          if (this.social.isBlocking(id, row.id) || this.social.isBlocking(row.id, id)) continue;
          if (this.book.statusOf(row.id, now) !== 'online') continue;
          if (this.invites.add(id, row.id, roomId, crypto.randomUUID(), now)) sent += 1;
        }
        return sent ? Response.json({ ok: true, sent }) : Response.json({ ok: false, error: 'None of them can be invited right now.' }, { status: 400 });
      }
      if (op === 'f:inviteAnswer') {
        this.invites.answer(id, typeof body?.inviteId === 'string' ? body.inviteId : '');
        return Response.json({ ok: true });
      }
      if (op === 'f:list') {
        const view = friendsView(c, id, now);
        const withStatus = view.friends.map((p) => {
          const row = this.store.byUsername(p.username);
          return { ...p, ...statusOf(row?.id) };
        });
        return Response.json({ ...view, friends: withStatus });
      }
      if (op === 'f:request') return reply(requestFriend(c, id, body?.username, now));
      if (op === 'f:answer') return reply(answerFriend(c, id, body?.username, answer, now));
      if (op === 'f:remove') return reply(removeFriend(c, id, body?.username));
      if (op === 'f:send') return reply(sendCoins(c, id, body?.username, body?.amount, `send-${id}-${ref}`, now));
      if (op === 'f:ask') return reply(askCoins(c, id, body?.username, body?.amount, crypto.randomUUID(), now));
      if (op === 'f:askAnswer') return reply(answerAsk(c, id, body?.askId, answer, now));
      if (op === 'f:askCancel') return reply(cancelAsk(c, id, body?.askId));
    }

    if (op === 'google' && typeof body?.email === 'string') return Response.json(signInWithGoogle(this.store, body.email, now));
    if (op === 'register' && typeof body?.passwordHash === 'string') {
      const made = registerUser(this.store, { username: body.username, passwordHash: body.passwordHash, displayName: body.displayName, contactEmail: body.contactEmail }, now);
      return made.ok ? Response.json(made.account, { status: 201 }) : Response.json({ error: made.error }, { status: 409 });
    }
    if (op === 'credentials') {
      const found = credentialsFor(this.store, body?.username);
      return found ? Response.json(found) : Response.json({ error: 'No such account.' }, { status: 404 });
    }
    // The list of rooms people can join (rooms report here when they change; a room not heard from for a while drops off).
    if (op === 'roomUpsert' && typeof body?.code === 'string' && body.listing && typeof body.listing === 'object') {
      this.sql.exec('INSERT OR REPLACE INTO room_list (code, body, at) VALUES (?, ?, ?)', body.code, JSON.stringify(body.listing), now);
      return Response.json({ ok: true });
    }
    if (op === 'roomRemove' && typeof body?.code === 'string') {
      this.sql.exec('DELETE FROM room_list WHERE code = ?', body.code);
      return Response.json({ ok: true });
    }
    if (op === 'roomList') {
      this.sql.exec('DELETE FROM room_list WHERE at < ?', now - ROOM_LIST_TTL_MS);
      const rooms = this.sql.exec('SELECT body FROM room_list ORDER BY at DESC LIMIT 100').toArray().map((r) => JSON.parse(String(r.body)));
      return Response.json({ rooms });
    }
    if (op === 'boost') return Response.json(boostAt(this.boostStore.until(), now));
    if (op === 'setBoost') {
      this.boostStore.set(boostEnd(body?.hours, now));
      return Response.json(boostAt(this.boostStore.until(), now));
    }
    if (op === 'broadcast') return Response.json(activeBroadcast(this.broadcastStore.get(), now));
    if (op === 'setBroadcast') {
      const text = cleanBroadcast(body?.text);
      const until = broadcastEnd(body?.hours, now);
      this.broadcastStore.set(text, text ? until : 0, now);
      return Response.json(activeBroadcast(this.broadcastStore.get(), now));
    }
    if (op === 'adminLive') {
      const players = this.store.users().filter((u) => u.role === 'user');
      return Response.json({ registered: players.length, joinedToday: players.filter((u) => u.createdAt >= now - 24 * 3600_000).length, ...this.book.counts(now) });
    }
    if (op === 'stats') return Response.json(registrationStats(this.store, Number(body?.since) || 0, Number(body?.until) || Number.MAX_SAFE_INTEGER));
    if (op === 'players') return Response.json(playerList(this.store, this.social));
    if (op === 'playerHistory' && typeof body?.id === 'string') return Response.json(this.store.history(body.id));
    if (op === 'admin' && typeof body?.username === 'string') return Response.json(ensureAdmin(this.store, body.username.slice(0, 80), now));

    const account = id ? getAccount(this.store, id) : null;
    if (!account) return Response.json({ error: 'Account not found.' }, { status: 404 });

    const xp = this.social.stats(id).xp;
    if (op === 'get') return Response.json({ ...account, xp, kills: this.social.stats(id).kills, deaths: this.social.stats(id).deaths, played: this.social.stats(id).played, won: this.social.stats(id).won });
    if (op === 'update') {
      const checked = validatePatch(body?.patch);
      if (!checked.ok) return Response.json({ error: checked.error }, { status: 400 });
      // An account always keeps an email: a password account cannot drop its only one.
      const row = this.store.byId(id);
      if (checked.patch.contactEmail === null && row && row.role === 'user' && !row.email) return Response.json({ error: 'Keep an email address on your account.' }, { status: 400 });
      return Response.json({ ...updateProfile(this.store, id, checked.patch), xp });
    }
    if (op === 'link' && typeof body?.email === 'string') {
      const linked = linkGoogle(this.store, id, body.email);
      return linked.ok ? Response.json(linked.account) : Response.json({ error: linked.error }, { status: 409 });
    }
    if (op === 'favourites') return Response.json(this.store.favourites(id));
    if (op === 'setFavourites') {
      const ids = cleanFavouriteIds(body?.ids);
      if (!ids || !CATALOG_KINDS.includes(body?.kind as CatalogKind)) return Response.json({ error: 'Nothing to save.' }, { status: 400 });
      this.store.setFavourites(id, body?.kind as CatalogKind, ids);
      return Response.json(this.store.favourites(id));
    }
    if (op === 'layouts') return Response.json(JSON.parse(this.store.layouts(id) ?? '{}'));
    if (op === 'setLayouts') {
      const json = cleanLayouts(body?.layouts);
      if (json === null) return Response.json({ error: 'Nothing to save.' }, { status: 400 });
      this.store.setLayouts(id, json);
      return Response.json(JSON.parse(json));
    }
    if (op === 'daily') return Response.json({ ...dailyView(this.daily, id, now), streak: streakNow(this.streaks, id, now) });
    if (op === 'streak') return Response.json(claimStreak(this.streaks, this.coins, id, now));
    if (op === 'history') return Response.json(this.store.history(id));
    if (op === 'practice') {
      // A finished game against bots: the player's own XP counts (capped, and not more often than a real game could end).
      if (!/^(u_[a-f0-9]{24}|admin)$/.test(id)) return Response.json({ ok: false, error: 'Sign in to earn XP.' }, { status: 403 });
      const last = this.lastPractice.get(id) ?? 0;
      if (now - last < PRACTICE_GAP_MS) return Response.json({ ok: false, error: 'Too soon.' }, { status: 429 });
      this.lastPractice.set(id, now);
      const xp = Math.max(0, Math.min(PRACTICE_XP_CAP, Math.floor(Number(body?.xp) || 0)));
      recordGameWithRewards(this.social, this.coins, [{ account: id, won: body?.won === true, xp: boosted(xp, boostAt(this.boostStore.until(), now).multiplier), kills: Number(body?.kills) || 0, deaths: Number(body?.deaths) || 0 }], now, this.daily);
      return Response.json({ ok: true, xp: this.social.stats(id).xp });
    }
    if (op === 'addHistory') {
      const items = (Array.isArray(body?.items) ? body.items : [body?.item]).slice(0, MAX_HISTORY);
      let kept = 0;
      for (const raw of items) {
        const item = validateHistoryItem(raw);
        if (item) {
          this.store.addHistory(id, item);
          kept += 1;
        }
      }
      return Response.json({ kept });
    }
    if (op === 'delete') return Response.json({ ok: deleteAccount(this.store, id) });
    return Response.json({ error: 'Not found.' }, { status: 404 });
  }
}
