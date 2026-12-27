import { ASK_EXPIRES_MS, SEND_DAILY_CAP, SEND_MIN, SEND_MIN_BALANCE } from '../../src/net/coins';
import { cleanUsername, type AccountStore } from './accounts';
import { getBalance, transfer, type CoinStore } from './coins';
import { eitherBlocks, type SocialStore } from './social';

/**
 * Friends and coin requests. A player finds another by username, sends a friend request, and the other accepts.
 * Only friends can send coins or ask for coins. Asking is a request: coins move only when the friend says yes.
 */
export interface Link {
  /** The two accounts, in order (a < b), so a pair has one row. */
  a: string;
  b: string;
  status: 'pending' | 'accepted';
  /** Who sent the friend request. */
  requester: string;
  at: number;
}
export interface Ask {
  id: string;
  /** The player asking for coins. */
  borrower: string;
  /** The friend who is asked. */
  lender: string;
  amount: number;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  at: number;
}

export interface FriendStore {
  link(x: string, y: string): Link | null;
  putLink(link: Link): void;
  deleteLink(x: string, y: string): void;
  linksOf(id: string): Link[];
  ask(id: string): Ask | null;
  putAsk(ask: Ask): void;
  asksOf(id: string): Ask[];
}

const order = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);

export class MemoryFriends implements FriendStore {
  private links = new Map<string, Link>();
  private asks = new Map<string, Ask>();
  link(x: string, y: string) { return this.links.get(order(x, y).join('|')) ?? null; }
  putLink(l: Link) { this.links.set(`${l.a}|${l.b}`, { ...l }); }
  deleteLink(x: string, y: string) { this.links.delete(order(x, y).join('|')); }
  linksOf(id: string) { return [...this.links.values()].filter((l) => l.a === id || l.b === id); }
  ask(id: string) { return this.asks.get(id) ?? null; }
  putAsk(a: Ask) { this.asks.set(a.id, { ...a }); }
  asksOf(id: string) { return [...this.asks.values()].filter((a) => a.borrower === id || a.lender === id); }
}

export class SqlFriends implements FriendStore {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS friend_links (a TEXT NOT NULL, b TEXT NOT NULL, status TEXT NOT NULL, requester TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (a, b))');
    sql.exec('CREATE TABLE IF NOT EXISTS coin_asks (id TEXT PRIMARY KEY, borrower TEXT NOT NULL, lender TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL, at INTEGER NOT NULL)');
  }
  private toLink(r: Record<string, unknown>): Link {
    return { a: r.a as string, b: r.b as string, status: r.status as Link['status'], requester: r.requester as string, at: Number(r.at) };
  }
  private toAsk(r: Record<string, unknown>): Ask {
    return { id: r.id as string, borrower: r.borrower as string, lender: r.lender as string, amount: Number(r.amount), status: r.status as Ask['status'], at: Number(r.at) };
  }
  link(x: string, y: string) {
    const [a, b] = order(x, y);
    const r = this.sql.exec('SELECT * FROM friend_links WHERE a = ? AND b = ?', a, b).toArray()[0];
    return r ? this.toLink(r) : null;
  }
  putLink(l: Link) {
    this.sql.exec('INSERT OR REPLACE INTO friend_links (a, b, status, requester, at) VALUES (?, ?, ?, ?, ?)', l.a, l.b, l.status, l.requester, l.at);
  }
  deleteLink(x: string, y: string) {
    const [a, b] = order(x, y);
    this.sql.exec('DELETE FROM friend_links WHERE a = ? AND b = ?', a, b);
  }
  linksOf(id: string) {
    return this.sql.exec('SELECT * FROM friend_links WHERE a = ? OR b = ?', id, id).toArray().map((r) => this.toLink(r));
  }
  ask(id: string) {
    const r = this.sql.exec('SELECT * FROM coin_asks WHERE id = ?', id).toArray()[0];
    return r ? this.toAsk(r) : null;
  }
  putAsk(a: Ask) {
    this.sql.exec('INSERT OR REPLACE INTO coin_asks (id, borrower, lender, amount, status, at) VALUES (?, ?, ?, ?, ?, ?)', a.id, a.borrower, a.lender, a.amount, a.status, a.at);
  }
  asksOf(id: string) {
    return this.sql.exec('SELECT * FROM coin_asks WHERE borrower = ? OR lender = ? ORDER BY at DESC LIMIT 200', id, id).toArray().map((r) => this.toAsk(r));
  }
}

/* ───────── What the app sees ───────── */

export interface Person {
  username: string;
  displayName: string;
  /** True for the admin, who appears in a player's list only when the admin added them. */
  admin?: boolean;
}
export type Relation = 'none' | 'friend' | 'sent' | 'received' | 'blocked';
export interface Found extends Person {
  relation: Relation;
}
export interface AskView extends Person {
  id: string;
  amount: number;
  at: number;
}
export interface FriendsView {
  friends: Person[];
  /** Friend requests waiting for me to accept. */
  incoming: Person[];
  /** Friend requests I sent. */
  outgoing: Person[];
  /** Friends asking me for coins. */
  asksToMe: AskView[];
  /** My requests for coins that are still waiting. */
  myAsks: AskView[];
  /** What I have sent in the last 24 hours, and the most I can. */
  sentToday: number;
  cap: number;
}
type Done<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const MAX_FRIENDS = 200;
const MAX_PENDING_OUT = 30;
const MAX_ASK = SEND_DAILY_CAP;

interface Ctx {
  accounts: AccountStore;
  friends: FriendStore;
  coins: CoinStore;
  /** Blocks between players (absent in tests that do not need them). */
  social?: SocialStore;
}

function personOf(c: Ctx, id: string): Person | null {
  // The admin is a friend only when the admin adds the player; the player sees "Admin" in the list.
  if (id === 'admin') return { username: 'admin', displayName: 'Admin', admin: true };
  const row = c.accounts.byId(id);
  return row?.username ? { username: row.username, displayName: row.displayName } : null;
}
const idOf = (c: Ctx, username: unknown): string | null => {
  const raw = typeof username === 'string' ? username.trim().toLowerCase() : '';
  const name = /^u_[a-f0-9]{24}$/.test(raw) ? raw : cleanUsername(username);
  // A Google player with no username is named by account id (the admin sees every player, so can add them too).
  const row = name ? (/^u_[a-f0-9]{24}$/.test(name) ? c.accounts.byId(name) : c.accounts.byUsername(name)) : null;
  return row && row.role === 'user' ? row.id : null;
};
const isFriend = (c: Ctx, x: string, y: string): boolean => c.friends.link(x, y)?.status === 'accepted';
const live = (a: Ask, now: number): boolean => a.status === 'pending' && now - a.at < ASK_EXPIRES_MS;

/** Players whose username starts with what was typed (two or more characters). Not yourself. */
export function searchPlayers(c: Ctx, me: string, raw: unknown): Found[] {
  const q = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!/^[a-z0-9_.]{2,20}$/.test(q)) return [];
  return c.accounts
    .searchUsernames(q, 12)
    // A player who blocked me does not show up; one I blocked shows as blocked.
    .filter((r) => r.id !== me && r.username && !c.social?.isBlocking(r.id, me))
    .map((r) => {
      const l = c.friends.link(me, r.id);
      const relation: Relation = c.social?.isBlocking(me, r.id) ? 'blocked' : !l ? 'none' : l.status === 'accepted' ? 'friend' : l.requester === me ? 'sent' : 'received';
      return { username: r.username!, displayName: r.displayName, relation };
    });
}

/** Sends a friend request. If that player already asked me, we become friends right away. */
export function requestFriend(c: Ctx, me: string, username: unknown, now: number): Done<{ relation: Relation }> {
  const other = idOf(c, username);
  if (!other) return { ok: false, error: 'No player has that username.' };
  if (other === me) return { ok: false, error: 'That is you.' };
  if (eitherBlocks(c.social, me, other)) return { ok: false, error: 'You cannot send a friend request to this player.' };
  const l = c.friends.link(me, other);
  const [a, b] = order(me, other);
  if (l?.status === 'accepted') return { ok: true, relation: 'friend' };
  if (l && l.requester === other) {
    c.friends.putLink({ ...l, status: 'accepted', at: now });
    return { ok: true, relation: 'friend' };
  }
  if (l) return { ok: true, relation: 'sent' };
  const links = c.friends.linksOf(me);
  if (links.filter((x) => x.status === 'accepted').length >= MAX_FRIENDS) return { ok: false, error: 'Your friends list is full.' };
  if (links.filter((x) => x.status === 'pending' && x.requester === me).length >= MAX_PENDING_OUT) return { ok: false, error: 'You have too many requests waiting. Wait for answers first.' };
  c.friends.putLink({ a, b, status: 'pending', requester: me, at: now });
  return { ok: true, relation: 'sent' };
}

/** Accepts or declines a friend request someone sent me. */
export function answerFriend(c: Ctx, me: string, username: unknown, accept: boolean, now: number): Done {
  const other = idOf(c, username);
  const l = other ? c.friends.link(me, other) : null;
  if (!other || !l || l.status !== 'pending' || l.requester !== other) return { ok: false, error: 'There is no request from that player.' };
  if (accept) c.friends.putLink({ ...l, status: 'accepted', at: now });
  else c.friends.deleteLink(me, other);
  return { ok: true };
}

/** Removes a friend, or takes back a request I sent. Coin requests between us are dropped. */
export function removeFriend(c: Ctx, me: string, username: unknown): Done {
  const other = idOf(c, username);
  if (!other) return { ok: false, error: 'No player has that username.' };
  c.friends.deleteLink(me, other);
  for (const a of c.friends.asksOf(me)) {
    if (a.status === 'pending' && (a.borrower === other || a.lender === other)) c.friends.putAsk({ ...a, status: 'cancelled' });
  }
  return { ok: true };
}

/** The admin adds a player as a friend: it is accepted at once, so the player sees the admin in their list. */
export function adminAddFriend(c: Ctx, username: unknown, now: number): Done {
  const other = idOf(c, username);
  if (!other) return { ok: false, error: 'No player has that username.' };
  const [a, b] = order('admin', other);
  c.friends.putLink({ a, b, status: 'accepted', requester: 'admin', at: now });
  return { ok: true };
}

export function friendsView(c: Ctx, me: string, now: number): FriendsView {
  const view: FriendsView = { friends: [], incoming: [], outgoing: [], asksToMe: [], myAsks: [], sentToday: c.coins.sentSince(me, now - 24 * 60 * 60 * 1000), cap: SEND_DAILY_CAP };
  for (const l of c.friends.linksOf(me)) {
    const p = personOf(c, l.a === me ? l.b : l.a);
    if (!p) continue;
    if (l.status === 'accepted') view.friends.push(p);
    else if (l.requester === me) view.outgoing.push(p);
    else view.incoming.push(p);
  }
  view.friends.sort((x, y) => (x.username < y.username ? -1 : 1));
  for (const a of c.friends.asksOf(me)) {
    if (!live(a, now)) continue;
    const mine = a.borrower === me;
    const p = personOf(c, mine ? a.lender : a.borrower);
    if (p) (mine ? view.myAsks : view.asksToMe).push({ ...p, id: a.id, amount: a.amount, at: a.at });
  }
  return view;
}

/** Gives coins to a friend. */
export function sendCoins(c: Ctx, me: string, username: unknown, amount: unknown, ref: string, now: number): Done<{ balance: number }> {
  const other = idOf(c, username);
  if (!other) return { ok: false, error: 'No player has that username.' };
  // The admin can send to any player by username; everyone else only to friends, and only while holding more than 500.
  if (me !== 'admin' && !isFriend(c, me, other)) return { ok: false, error: 'You can only send coins to friends.' };
  if (me !== 'admin' && getBalance(c.coins, me, now) <= SEND_MIN_BALANCE) return { ok: false, error: `You can send coins once you have more than ${SEND_MIN_BALANCE}.` };
  if (eitherBlocks(c.social, me, other)) return { ok: false, error: 'You cannot send coins to this player.' };
  const done = transfer(c.coins, me, other, Number(amount), ref, now);
  return done.ok ? { ok: true, balance: done.balance } : { ok: false, error: done.error };
}

/** Asks a friend for coins (a borrow request). Nothing moves until the friend accepts. */
export function askCoins(c: Ctx, me: string, username: unknown, amount: unknown, id: string, now: number): Done {
  const other = idOf(c, username);
  const n = Number(amount);
  if (!other) return { ok: false, error: 'No player has that username.' };
  if (!isFriend(c, me, other)) return { ok: false, error: 'You can only ask friends for coins.' };
  if (eitherBlocks(c.social, me, other)) return { ok: false, error: 'You cannot ask this player for coins.' };
  if (!Number.isInteger(n) || n < SEND_MIN || n > MAX_ASK) return { ok: false, error: `Ask for ${SEND_MIN} to ${MAX_ASK} coins.` };
  const mine = c.friends.asksOf(me).filter((a) => live(a, now) && a.borrower === me);
  if (mine.some((a) => a.lender === other)) return { ok: false, error: 'You already asked that friend. Wait for an answer.' };
  if (mine.length >= 10) return { ok: false, error: 'You have too many requests waiting.' };
  c.friends.putAsk({ id, borrower: me, lender: other, amount: n, status: 'pending', at: now });
  return { ok: true };
}

/** The friend who was asked says yes (the coins move now) or no. */
export function answerAsk(c: Ctx, me: string, id: unknown, accept: boolean, now: number): Done<{ balance: number }> {
  const a = typeof id === 'string' ? c.friends.ask(id) : null;
  if (!a || a.lender !== me || a.status !== 'pending') return { ok: false, error: 'That request is no longer there.' };
  if (!live(a, now)) return { ok: false, error: 'That request ran out.' };
  if (!accept) {
    c.friends.putAsk({ ...a, status: 'declined' });
    return { ok: true, balance: getBalance(c.coins, me, now) };
  }
  if (!isFriend(c, me, a.borrower)) return { ok: false, error: 'You are not friends any more.' };
  const done = transfer(c.coins, me, a.borrower, a.amount, `ask-${a.id}`, now);
  if (!done.ok) return { ok: false, error: done.error };
  c.friends.putAsk({ ...a, status: 'accepted' });
  return { ok: true, balance: done.balance };
}

/** The player who asked takes the request back. */
export function cancelAsk(c: Ctx, me: string, id: unknown): Done {
  const a = typeof id === 'string' ? c.friends.ask(id) : null;
  if (!a || a.borrower !== me || a.status !== 'pending') return { ok: false, error: 'That request is no longer there.' };
  c.friends.putAsk({ ...a, status: 'cancelled' });
  return { ok: true };
}
