import type { BadgeId, GameState } from './types';

/**
 * Badges are a small recognition, not part of the rules: nothing about a badge changes how the game is played.
 * The "first" badges go to whoever does the thing first in a game; Revenge can be earned once by each player.
 */
export const BADGES: Record<BadgeId, { title: string; description: string }> = {
  'first-draw': { title: 'First to draw', description: 'The first player to bring a coin out of home.' },
  'first-kill': { title: 'First kill', description: 'Made the first kill of the game.' },
  'first-pivot': { title: 'First into the pivot', description: 'The first player to bring a coin into the pivot.' },
  'first-centre': { title: 'First to the centre', description: 'The first player to bring a coin to the centre.' },
  revenge: { title: 'Revenge', description: 'Killed a coin of a player who had killed yours.' },
};

export const BADGE_ORDER: BadgeId[] = ['first-draw', 'first-kill', 'first-pivot', 'first-centre', 'revenge'];

/** Gives a "first" badge to a seat, unless someone already has it. */
export function awardFirst(state: GameState, id: BadgeId, seat: number): GameState {
  const list = state.badges ?? [];
  if (list.some((b) => b.id === id)) return state;
  return { ...state, badges: [...list, { id, seat, turn: state.turnNumber }] };
}

/** Gives a badge to a seat once (each seat can earn it, but only one time). */
function awardOncePerSeat(state: GameState, id: BadgeId, seat: number): GameState {
  const list = state.badges ?? [];
  if (list.some((b) => b.id === id && b.seat === seat)) return state;
  return { ...state, badges: [...list, { id, seat, turn: state.turnNumber }] };
}

/**
 * The kill matrix: kills[a][b] is how many of b's coins a has killed. A kill is a revenge kill when the victim
 * has killed more of the killer's coins than the killer has killed of theirs: the killer is getting even.
 */
export function isRevengeKill(kills: number[][] | undefined, killer: number, victim: number): boolean {
  return (kills?.[victim]?.[killer] ?? 0) > (kills?.[killer]?.[victim] ?? 0);
}

/** Notes a kill in the matrix and gives out the badges it earns. */
export function recordKill(state: GameState, killer: number, victim: number): GameState {
  const size = state.config.seats.length;
  const old = state.kills ?? Array.from({ length: size }, () => Array.from({ length: size }, () => 0));
  const revenge = isRevengeKill(old, killer, victim);
  const kills = old.map((row, a) => row.map((n, b) => (a === killer && b === victim ? n + 1 : n)));
  let next: GameState = { ...state, kills };
  next = awardFirst(next, 'first-kill', killer);
  if (revenge) next = awardOncePerSeat(next, 'revenge', killer);
  return next;
}

/** The badges a seat has earned, in a steady order. */
export function badgesOfSeat(state: GameState, seat: number): BadgeId[] {
  const mine = new Set((state.badges ?? []).filter((b) => b.seat === seat).map((b) => b.id));
  return BADGE_ORDER.filter((id) => mine.has(id));
}
