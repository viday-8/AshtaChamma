import { isSafeCell } from './boardConfig';
import { MAX_THROW } from './seedEngine';
import { cellOfCoin, routeOfSeat } from './boardState';
import { LAST_TRACK_INDEX, ROAMING_LAST_INDEX } from './pathConfig';
import type { Coin, GameState } from './types';

/**
 * How many opponents could land on a normal cell with their next throw.
 * Used by the hard bot and for "vulnerable" checks. Safe cells are never
 * threatened, because nothing can be captured there.
 */
export function opponentThreatCount(state: GameState, cellId: string, seat: number): number {
  if (isSafeCell(cellId)) return 0;
  let threats = 0;

  for (const other of state.config.seats) {
    if (other.seat === seat) continue;
    const route = routeOfSeat(state.config, other.seat);
    const otherCoins = state.coins.filter((c) => c.seat === other.seat);

    // A coin in home can enter onto its start cell.
    const hasHomeCoin = otherCoins.some((c) => c.state === 'HOME');
    if (
      hasHomeCoin &&
      route[0] === cellId &&
      Object.keys(state.config.entryPolicy.entryCounts).length > 0
    ) {
      threats++;
      continue;
    }

    for (const coin of otherCoins) {
      if (coin.state !== 'ON_BOARD') continue;
      const maxIndex = state.captures[other.seat] > 0 ? LAST_TRACK_INDEX : ROAMING_LAST_INDEX;
      for (let d = 1; d <= MAX_THROW; d++) {
        const target = coin.pathIndex + d;
        if (target > maxIndex) break;
        if (route[target] === cellId) {
          threats++;
          break;
        }
      }
    }
  }
  return threats;
}

export function isThreatenedCoin(state: GameState, coin: Coin): boolean {
  if (coin.state !== 'ON_BOARD') return false;
  const cell = cellOfCoin(state.config, coin);
  return cell !== null && opponentThreatCount(state, cell, coin.seat) > 0;
}
