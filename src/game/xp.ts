import { badgesOfSeat } from './badges';
import type { GameState } from './types';

/**
 * XP and levels. A signed-in player earns XP for how they play in an online game. XP only goes up: nothing a player
 * does (a missed kill, a lost coin, a loss) ever takes XP away. Each level is a little bigger than the one before.
 * Big moments (winning, bringing a coin to the centre, a kill) are worth more; small ones (a power throw) less.
 */
export const XP_PER_LEVEL = 50;
/** Coins paid for every level a player reaches. */
export const LEVEL_UP_COINS = 500;

/** Every level after the first asks for this much more XP than the one before (level 1: 50, level 2: 65, level 3: 80 ...). */
export const XP_LEVEL_STEP = 15;
/** How much XP it takes to clear a level (level 1 = 50, then 15 more for each next level). */
export const levelSize = (level: number): number => XP_PER_LEVEL + XP_LEVEL_STEP * (Math.max(1, Math.floor(level)) - 1);
/** The total XP at which a level begins (level 1 = 0, level 2 = 50, level 3 = 115 ...). */
export const levelStart = (level: number): number => {
  const k = Math.max(1, Math.floor(level)) - 1;
  return XP_PER_LEVEL * k + (XP_LEVEL_STEP * k * (k - 1)) / 2;
};
/** Level 1 at 0 XP; each level asks for a bit more XP than the one before. */
export const levelOf = (xp: number): number => {
  const x = Math.max(0, Math.floor(xp) || 0);
  let level = 1;
  while (x >= levelStart(level + 1)) level += 1;
  return level;
};
/** XP gathered inside the current level (0 up to the size of that level, minus 1). */
export const xpIntoLevel = (xp: number): number => Math.max(0, Math.floor(xp) || 0) - levelStart(levelOf(xp));
/** How much XP the player's current level asks for in all. */
export const xpLevelSize = (xp: number): number => levelSize(levelOf(xp));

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
  powerCap: 1000, // no practical limit: every power throw counts (it used to stop after 6)
};

/** What a seat earned in a finished game. Always 0 or more, and 0 until the game is over. */
export function gameXp(state: GameState, seat: number): XpResult {
  if (state.phase !== 'GAME_OVER') return { total: 0, items: [] };
  const items: XpItem[] = [];
  const add = (key: string, label: string, xp: number, times?: number) => {
    if (xp > 0) items.push({ key, label, xp, ...(times && times > 1 ? { times } : {}) });
  };
  const R = XP_RULES;

  add('played', 'Played', R.played);

  const index = (state.placings ?? []).indexOf(seat);
  if (index >= 0) add('place', index === 0 ? 'Win' : ['', '2nd', '3rd'][index] ?? `${index + 1}th`, R.place[Math.min(index, R.place.length - 1)]);

  const kills = state.captures[seat] ?? 0;
  const counted = Math.min(kills, R.killCap);
  add('kills', 'Kills', counted * R.kill, counted);
  if (kills >= R.hatTrickKills) add('hat-trick', 'Hat-trick', R.hatTrick);

  const own = state.coins.filter((c) => c.seat === seat);
  const home = own.filter((c) => c.state === 'FINISHED').length;
  add('centre', 'Centre', home * R.centreCoin, home);

  const badges = badgesOfSeat(state, seat);
  if (badges.includes('revenge')) add('revenge', 'Revenge', R.revenge);
  for (const b of badges) if (R.firstBadge[b]) add(`badge-${b}`, b === 'first-draw' ? 'First draw' : b === 'first-kill' ? 'First kill' : b === 'first-pivot' ? 'First pivot' : 'First centre', R.firstBadge[b]);

  // Slipped away from every hunter: nobody got a coin of yours, even though the others were killing.
  const othersKilled = state.captures.reduce((sum, n, s) => (s === seat ? sum : sum + (n ?? 0)), 0);
  if ((state.stats?.lost?.[seat] ?? 0) === 0 && othersKilled >= R.untouchedNeeds) add('untouched', 'Untouched', R.untouched);

  const powers = Math.min(state.stats?.powers?.[seat] ?? 0, R.powerCap);
  add('powers', 'Power', powers * R.powerThrow, powers);

  return { total: items.reduce((a, i) => a + i.xp, 0), items };
}

/** A game's XP with a boost on (for example 2 = double XP): the extra shows as its own line, so the player sees where it came from. */
export function withBoost(result: XpResult, multiplier: number): XpResult {
  if (multiplier <= 1 || result.total <= 0) return result;
  const extra = Math.round(result.total * (multiplier - 1));
  return { total: result.total + extra, items: [...result.items, { key: 'boost', label: 'Double XP bonus', xp: extra }] };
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
