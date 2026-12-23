import { badgesOfSeat } from './badges';
import type { GameState } from './types';

/**
 * XP and levels. A signed-in player earns XP for how they play in an online game. XP only goes up: nothing a player
 * does (a missed kill, a lost coin, a loss) ever takes XP away. Every level is the same size.
 * Big moments (winning, bringing a coin to the centre, a kill) are worth more; small ones (a power throw) less.
 */
export const XP_PER_LEVEL = 50;
/** Coins paid for every level a player reaches. */
export const LEVEL_UP_COINS = 500;

/** Level 1 at 0 XP; one level more for every 50 XP. */
export const levelOf = (xp: number): number => Math.floor(Math.max(0, xp) / XP_PER_LEVEL) + 1;
/** XP gathered inside the current level (0 to 49). */
export const xpIntoLevel = (xp: number): number => Math.max(0, Math.floor(xp)) % XP_PER_LEVEL;

export interface XpItem {
  key: string;
  /** English label (run through t() when shown). */
  label: string;
  xp: number;
  /** How many times it happened (for "x3"), when it can repeat. */
  times?: number;
}
export interface XpResult {
  total: number;
  items: XpItem[];
}

/** XP per event. Kept in one place so the balance is easy to read and change. */
export const XP_RULES = {
  played: 3,
  place: [20, 12, 8, 4] as const,
  kill: 3,
  killCap: 10,
  revenge: 6,
  firstBadge: { 'first-draw': 2, 'first-kill': 4, 'first-pivot': 3, 'first-centre': 5 } as Record<string, number>,
  centreCoin: 4,
  hatTrick: 8,
  hatTrickKills: 3,
  untouched: 10,
  untouchedNeeds: 2,
  powerThrow: 1,
  powerCap: 6,
};

/** What a seat earned in a finished game. Always 0 or more, and 0 until the game is over. */
export function gameXp(state: GameState, seat: number): XpResult {
  if (state.phase !== 'GAME_OVER') return { total: 0, items: [] };
  const items: XpItem[] = [];
  const add = (key: string, label: string, xp: number, times?: number) => {
    if (xp > 0) items.push({ key, label, xp, ...(times && times > 1 ? { times } : {}) });
  };
  const R = XP_RULES;

  add('played', 'Played to the end', R.played);

  const index = (state.placings ?? []).indexOf(seat);
  if (index >= 0) add('place', index === 0 ? 'Won the game' : `Finished ${['', '2nd', '3rd'][index] ?? `${index + 1}th`}`, R.place[Math.min(index, R.place.length - 1)]);

  const kills = state.captures[seat] ?? 0;
  const counted = Math.min(kills, R.killCap);
  add('kills', 'Kills', counted * R.kill, counted);
  if (kills >= R.hatTrickKills) add('hat-trick', 'Hat-trick of kills', R.hatTrick);

  const own = state.coins.filter((c) => c.seat === seat);
  const home = own.filter((c) => c.state === 'FINISHED').length;
  add('centre', 'Coins home in the centre', home * R.centreCoin, home);

  const badges = badgesOfSeat(state, seat);
  if (badges.includes('revenge')) add('revenge', 'Sweet revenge', R.revenge);
  for (const b of badges) if (R.firstBadge[b]) add(`badge-${b}`, b === 'first-draw' ? 'First to draw' : b === 'first-kill' ? 'First kill' : b === 'first-pivot' ? 'First into the pivot' : 'First to the centre', R.firstBadge[b]);

  // Slipped away from every hunter: nobody got a coin of yours, even though the others were killing.
  const othersKilled = state.captures.reduce((sum, n, s) => (s === seat ? sum : sum + (n ?? 0)), 0);
  if ((state.stats?.lost?.[seat] ?? 0) === 0 && othersKilled >= R.untouchedNeeds) add('untouched', 'Escaped every kill', R.untouched);

  const powers = Math.min(state.stats?.powers?.[seat] ?? 0, R.powerCap);
  add('powers', 'Power throws', powers * R.powerThrow, powers);

  return { total: items.reduce((a, i) => a + i.xp, 0), items };
}

/** What each seat just earned between two states, for the "+3 XP" shown at the name (online games only). */
export function xpEvents(prev: GameState, next: GameState): { seat: number; xp: number }[] {
  if (prev.config.seats.length !== next.config.seats.length || next.phase === 'GAME_OVER' && prev.phase === 'GAME_OVER') return [];
  const R = XP_RULES;
  const out: { seat: number; xp: number }[] = [];
  for (const { seat } of next.config.seats) {
    let xp = 0;
    const k0 = prev.captures[seat] ?? 0;
    const k1 = next.captures[seat] ?? 0;
    if (k1 > k0) {
      xp += (Math.min(k1, R.killCap) - Math.min(k0, R.killCap)) * R.kill;
      if (k0 < R.hatTrickKills && k1 >= R.hatTrickKills) xp += R.hatTrick;
    }
    const fin = (s: GameState) => s.coins.filter((c) => c.seat === seat && c.state === 'FINISHED').length;
    if (fin(next) > fin(prev)) xp += (fin(next) - fin(prev)) * R.centreCoin;
    const p0 = prev.stats?.powers?.[seat] ?? 0;
    const p1 = next.stats?.powers?.[seat] ?? 0;
    if (p1 > p0) xp += (Math.min(p1, R.powerCap) - Math.min(p0, R.powerCap)) * R.powerThrow;
    const had = new Set(badgesOfSeat(prev, seat));
    for (const b of badgesOfSeat(next, seat)) {
      if (had.has(b)) continue;
      xp += b === 'revenge' ? R.revenge : (R.firstBadge[b] ?? 0);
    }
    if (xp > 0) out.push({ seat, xp });
  }
  return out;
}
