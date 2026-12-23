/**
 * Play coins: a virtual currency with no cash value (it cannot be bought, sold or withdrawn). Players put the same
 * stake into an online room and the first finishers win the pot. The server keeps every balance; the page only
 * shows them, so nothing here can be changed from the browser.
 */
/** What a new account starts with (and what an existing account is given the first time its balance is read). */
export const WELCOME_COINS = 500;
/** A guest has this many to bet with every visit; it is not saved, and a guest room is for guests only. */
export const GUEST_COINS = 100;
export const MIN_BET = 10;
/** The admin never runs out: the server reports this number and the page shows it as unlimited. */
export const ADMIN_COINS = 1_000_000_000;
/** What a friend can be sent or asked for, at least ... */
export const SEND_MIN = 10;
/** A player (not the admin) can send coins to a friend only while they hold more than this many. */
export const SEND_MIN_BALANCE = 500;
/** ... and the most a player can send to friends in 24 hours (the admin has no limit). */
export const SEND_DAILY_CAP = 1000;
/** A request for coins that nobody answers is dropped after this long. */
export const ASK_EXPIRES_MS = 7 * 24 * 60 * 60 * 1000;
/** True for a balance that is the admin's unlimited one. */
export const isUnlimited = (balance: number): boolean => balance >= ADMIN_COINS;
/** Sharing the game's link earns this many coins ... */
export const INVITE_REWARD = 500;
/** ... at most once in this long, so tapping Share again and again cannot print coins. */
export const INVITE_COOLDOWN_MS = 24 * 60 * 60 * 1000;
/** Share of the pot the winner takes when three or four players are in the room (the second finisher gets the rest). */
export const FIRST_SHARE = 0.6;

/** What a room shows everyone about its bet. */
export interface BetView {
  /** What each player put in. */
  stake: number;
  /** The coins at stake so far (stakes of the players who have joined). */
  pot: number;
  /** A guest room: guests play with their free 100 coins, and nothing is kept. */
  guestRoom: boolean;
  /** Once the game is over: the coins each seat won (only the first two finishers win). */
  payouts?: Record<number, number>;
}

/** Why a stake is not allowed, or null. */
export function betProblem(stake: unknown, who: { guest: boolean; balance?: number }): string | null {
  if (typeof stake !== 'number' || !Number.isInteger(stake)) return 'Enter the bet as a whole number of coins.';
  if (stake < MIN_BET) return `The smallest bet is ${MIN_BET} coins.`;
  if (who.guest && stake > GUEST_COINS) return `Guests can bet up to ${GUEST_COINS} coins. Create an account to bet more.`;
  if (!who.guest && who.balance !== undefined && stake > who.balance) return 'You do not have enough coins for that bet.';
  return null;
}

/**
 * The pot shared out by finishing order. Two players: the winner takes everything. Three or four: the first
 * finisher takes 60% and the second the rest; the others get nothing. `placings` lists seats, first finisher first.
 */
export function splitPot(pot: number, placings: readonly number[], players: number): Record<number, number> {
  if (placings.length === 0 || pot <= 0) return {};
  if (players <= 2 || placings.length === 1) return { [placings[0]]: pot };
  const first = Math.floor(pot * FIRST_SHARE);
  return { [placings[0]]: first, [placings[1]]: pot - first };
}
