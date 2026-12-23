import { ADMIN_COINS, INVITE_COOLDOWN_MS, INVITE_REWARD, SEND_DAILY_CAP, SEND_MIN, WELCOME_COINS } from '../../src/net/coins';

/**
 * The coin ledger. Every change is a row with a unique reference, so a request that is sent twice (a retry, a
 * restarted room) changes the balance only once. The balance is the sum of the rows: it cannot drift.
 */
export type CoinResult = { ok: true; balance: number; already?: boolean } | { ok: false; error: string; balance: number };

export interface CoinStore {
  /** The balance, giving the welcome coins the first time an account is seen. */
  balance(id: string, now: number): number;
  /** True if a row with this account, kind and reference exists. */
  has(id: string, kind: string, ref: string): boolean;
  add(id: string, delta: number, kind: string, ref: string, now: number): void;
  /** When this account last claimed the invite reward (0 = never). */
  lastInvite(id: string): number;
  /** How many coins this account sent to friends since the given time. */
  sentSince(id: string, since: number): number;
}

export class MemoryCoins implements CoinStore {
  private rows: { id: string; delta: number; kind: string; ref: string; at: number }[] = [];
  balance(id: string, now: number): number {
    if (!this.rows.some((r) => r.id === id)) this.add(id, WELCOME_COINS, 'welcome', 'welcome', now);
    return this.rows.filter((r) => r.id === id).reduce((n, r) => n + r.delta, 0);
  }
  has(id: string, kind: string, ref: string): boolean {
    return this.rows.some((r) => r.id === id && r.kind === kind && r.ref === ref);
  }
  add(id: string, delta: number, kind: string, ref: string, now: number): void {
    this.rows.push({ id, delta, kind, ref, at: now });
  }
  sentSince(id: string, since: number): number {
    return this.rows.filter((r) => r.id === id && r.kind === 'sent' && r.at > since).reduce((n, r) => n - r.delta, 0);
  }
  lastInvite(id: string): number {
    return Math.max(0, ...this.rows.filter((r) => r.id === id && r.kind === 'invite').map((r) => r.at));
  }
}

/** The admin has unlimited coins: nothing is ever taken from or added to the admin's account. */
const isAdmin = (id: string): boolean => id === 'admin';

export function getBalance(store: CoinStore, id: string, now: number): number {
  return isAdmin(id) ? ADMIN_COINS : store.balance(id, now);
}

/** Takes a stake. Not enough coins: nothing changes. The same reference twice takes it once. */
export function debit(store: CoinStore, id: string, amount: number, ref: string, now: number): CoinResult {
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'Bad amount.', balance: getBalance(store, id, now) };
  if (isAdmin(id)) return { ok: true, balance: ADMIN_COINS };
  const balance = store.balance(id, now);
  if (store.has(id, 'stake', ref)) return { ok: true, balance, already: true };
  if (balance < amount) return { ok: false, error: 'You do not have enough coins for that bet.', balance };
  store.add(id, -amount, 'stake', ref, now);
  return { ok: true, balance: balance - amount };
}

/** Gives coins back or pays a prize. The same kind and reference twice pays once. */
export function credit(store: CoinStore, id: string, amount: number, kind: 'refund' | 'prize' | 'level', ref: string, now: number): CoinResult {
  const balance = getBalance(store, id, now);
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'Bad amount.', balance };
  if (isAdmin(id)) return { ok: true, balance };
  if (store.has(id, kind, ref)) return { ok: true, balance, already: true };
  store.add(id, amount, kind, ref, now);
  return { ok: true, balance: balance + amount };
}

/** The reward for sharing the game: once per cooldown. */
export function claimInvite(store: CoinStore, id: string, now: number): CoinResult & { retryAt?: number } {
  if (isAdmin(id)) return { ok: false, error: 'The admin already has unlimited coins.', balance: ADMIN_COINS };
  const balance = store.balance(id, now);
  const last = store.lastInvite(id);
  if (last && now - last < INVITE_COOLDOWN_MS) {
    return { ok: false, error: 'You already got coins for sharing. You can earn more later.', balance, retryAt: last + INVITE_COOLDOWN_MS };
  }
  store.add(id, INVITE_REWARD, 'invite', `invite-${now}`, now);
  return { ok: true, balance: balance + INVITE_REWARD };
}

/**
 * Moves coins from one account to another (a gift, or a loan a friend agreed to). Both ledger rows share one reference,
 * so a retry moves the coins once. A player can send a limited amount a day; the admin is not limited and pays from nothing.
 */
export function transfer(store: CoinStore, from: string, to: string, amount: number, ref: string, now: number): CoinResult {
  const balance = getBalance(store, from, now);
  if (!Number.isInteger(amount) || amount < SEND_MIN) return { ok: false, error: `Send at least ${SEND_MIN} coins.`, balance };
  if (from === to) return { ok: false, error: 'You cannot send coins to yourself.', balance };
  if (store.has(from, 'sent', ref)) return { ok: true, balance, already: true };
  if (!isAdmin(from)) {
    if (balance < amount) return { ok: false, error: 'You do not have enough coins.', balance };
    const left = SEND_DAILY_CAP - store.sentSince(from, now - 24 * 60 * 60 * 1000);
    if (amount > left) return { ok: false, error: left > 0 ? `You can send ${left} more coins today.` : 'You have reached the most you can send in a day.', balance };
    store.add(from, -amount, 'sent', ref, now);
  }
  if (!isAdmin(to)) {
    store.balance(to, now); // an account's welcome coins are given on first sight: do that before its first row
    store.add(to, amount, 'received', ref, now);
  }
  return { ok: true, balance: isAdmin(from) ? balance : balance - amount };
}

export class SqlCoins implements CoinStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(`CREATE TABLE IF NOT EXISTS coin_ledger (account_id TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, delta INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (account_id, kind, ref))`);
  }
  balance(id: string, now: number): number {
    const seen = this.sql.exec('SELECT 1 AS x FROM coin_ledger WHERE account_id = ? LIMIT 1', id).toArray().length > 0;
    if (!seen) this.add(id, WELCOME_COINS, 'welcome', 'welcome', now);
    const row = this.sql.exec('SELECT COALESCE(SUM(delta), 0) AS n FROM coin_ledger WHERE account_id = ?', id).toArray()[0];
    return Number(row?.n ?? 0);
  }
  has(id: string, kind: string, ref: string): boolean {
    return this.sql.exec('SELECT 1 AS x FROM coin_ledger WHERE account_id = ? AND kind = ? AND ref = ?', id, kind, ref).toArray().length > 0;
  }
  add(id: string, delta: number, kind: string, ref: string, now: number): void {
    this.sql.exec('INSERT OR IGNORE INTO coin_ledger (account_id, kind, ref, delta, at) VALUES (?, ?, ?, ?, ?)', id, kind, ref, delta, now);
  }
  sentSince(id: string, since: number): number {
    const row = this.sql.exec("SELECT COALESCE(-SUM(delta), 0) AS n FROM coin_ledger WHERE account_id = ? AND kind = 'sent' AND at > ?", id, since).toArray()[0];
    return Number(row?.n ?? 0);
  }
  lastInvite(id: string): number {
    const row = this.sql.exec("SELECT COALESCE(MAX(at), 0) AS t FROM coin_ledger WHERE account_id = ? AND kind = 'invite'", id).toArray()[0];
    return Number(row?.t ?? 0);
  }
}
