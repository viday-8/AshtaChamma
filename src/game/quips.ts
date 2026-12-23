import type { GameState } from './types';

/**
 * Funny one-liners for the end of a game. Pure and steady: the same finished game always gets the same lines, so the
 * banner and the shared picture agree. Kind teasing only; nobody is ever named as bad at the game.
 */
export interface Quips {
  /** Under the winner's name. */
  winner: string;
  /** A light tease for the player who finished last (null when there is no last place worth teasing). */
  last: string | null;
  /** The line shown on the shared picture. */
  share: string;
}

const pick = <T,>(list: readonly T[], n: number): T => list[Math.abs(n) % list.length];

const WINNER_KILLER = ['The seeds are still looking for their coins.', 'Left a trail of sent-home coins.', 'Sent more coins home than a festival rush.'];
const WINNER_PEACEFUL = ['Won without a single kill. Sneaky.', 'Not one kill, all the glory.', 'Walked in so quietly nobody noticed.'];
const WINNER_UNTOUCHED = ['Not one coin lost. Slippery as a wet seed.', 'Nobody could catch them. Not once.'];
const WINNER_PLAIN = ['The chalk board bows down.', 'Seven seeds, one champion.', 'All the coins came home. Chai is on you!', 'A throw for the history books.'];
const LAST = ['The seeds just had other plans today.', 'Next time the throws will love you.', 'Brave to the very end.', 'Plot twist coming in the rematch.'];

export function quipsFor(state: GameState): Quips {
  const placings = state.placings ?? [];
  const w = placings[0];
  if (w === undefined) return { winner: '', last: null, share: 'A game to remember.' };
  const n = state.turnNumber + w * 7;
  const kills = state.captures[w] ?? 0;
  const lost = state.stats?.lost?.[w] ?? 0;
  const winner =
    kills >= 3 ? pick(WINNER_KILLER, n) : kills === 0 ? pick(WINNER_PEACEFUL, n) : lost === 0 ? pick(WINNER_UNTOUCHED, n) : pick(WINNER_PLAIN, n);
  const lastSeat = placings.length > 1 ? placings[placings.length - 1] : undefined;
  return { winner, last: lastSeat === undefined ? null : pick(LAST, n + lastSeat), share: winner };
}
