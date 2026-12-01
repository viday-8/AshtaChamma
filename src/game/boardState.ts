import { CENTRE_ID, HOME_SIDE_TURNS } from './boardConfig';
import { routeForQuarterTurns } from './pathConfig';
import type { Coin, GameConfig, GameState } from './types';

/** The track route a seat follows, from its home to the centre. */
export function routeOfSeat(config: GameConfig, seat: number): readonly string[] {
  const seatConfig = config.seats[seat];
  if (!seatConfig) throw new Error(`No seat ${seat}.`);
  return routeForQuarterTurns(HOME_SIDE_TURNS[seatConfig.side]);
}

/** The board cell a coin occupies, or null when it is in its home. */
export function cellOfCoin(config: GameConfig, coin: Coin): string | null {
  if (coin.state === 'HOME') return null;
  if (coin.state === 'FINISHED') return CENTRE_ID;
  return routeOfSeat(config, coin.seat)[coin.pathIndex] ?? null;
}

export function coinsOnBoardAt(state: GameState, cellId: string): Coin[] {
  return state.coins.filter(
    (coin) => coin.state === 'ON_BOARD' && cellOfCoin(state.config, coin) === cellId,
  );
}

export function coinsOfSeat(state: GameState, seat: number): Coin[] {
  return state.coins.filter((coin) => coin.seat === seat);
}

export function coinById(state: GameState, coinId: string): Coin | undefined {
  return state.coins.find((coin) => coin.id === coinId);
}
