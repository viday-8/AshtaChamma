import { DEFAULT_ENTRY_POLICY, DEFAULT_EXTRA_TURN_POLICY } from './entryEngine';
import { buildSeats, type BotLevel } from './playerConfig';
import { createGame } from './gameEngine';
import type { Coin, GameConfig, GameState } from './types';

/** Test helper: a standard game config. Not used by the app. */
export function makeConfig(opts: {
  total?: number;
  humans?: number;
  allowTestThrows?: boolean;
  passDevice?: boolean;
  botLevel?: BotLevel;
} = {}): GameConfig {
  const seats = buildSeats({
    totalSeats: (opts.total ?? 2) as 2 | 3 | 4,
    humanCount: opts.humans ?? 1,
    names: [],
    botLevel: opts.botLevel ?? 'mixed',
    teamMode: false,
  });
  return {
    seats,
    entryPolicy: DEFAULT_ENTRY_POLICY,
    extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
    allowTestThrows: opts.allowTestThrows ?? true,
    passDevice: opts.passDevice ?? true,
    teamMode: false,
  };
}

export function makeGame(opts: Parameters<typeof makeConfig>[0] = {}): GameState {
  return createGame(makeConfig(opts));
}

/** Test helper: moves a coin to a given state and track index. */
export function placeCoin(
  state: GameState,
  coinId: string,
  coin: Pick<Coin, 'state' | 'pathIndex' | 'everDrawn'>,
): GameState {
  return {
    ...state,
    coins: state.coins.map((c) => (c.id === coinId ? { ...c, ...coin } : c)),
  };
}
