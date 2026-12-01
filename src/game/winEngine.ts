import { COINS_PER_SEAT } from './playerConfig';
import type { GameState } from './types';

export function finishedCount(state: GameState, seat: number): number {
  return state.coins.filter((c) => c.seat === seat && c.state === 'FINISHED').length;
}

/** A seat wins only when all of its coins have reached the centre. */
export function winnerOf(state: GameState): number | null {
  for (const seat of state.config.seats) {
    if (finishedCount(state, seat.seat) >= COINS_PER_SEAT) return seat.seat;
  }
  return null;
}
