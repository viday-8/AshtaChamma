import type { GameState } from './types';

export interface Award {
  key: 'killer' | 'lucky' | 'unlucky';
  title: string;
  /** Who earned it (several names when tied). */
  names: string[];
  /** The number behind it, e.g. kills. */
  value: number;
  unit: string;
}

export interface GameAwards {
  awards: Award[];
  totalThrows: number;
  turns: number;
}

/** The seats with the highest value in a list (none when the best is 0). */
function leaders(values: readonly number[]): number[] {
  const best = Math.max(0, ...values);
  if (best === 0) return [];
  return values.flatMap((v, i) => (v === best ? [i] : []));
}

/** Fun awards for the game-over screen, worked out from the game's running totals. */
export function gameAwards(state: GameState): GameAwards {
  const seats = state.config.seats;
  const nameOf = (seat: number) => seats[seat]?.name ?? `Seat ${seat + 1}`;
  const stats = state.stats;
  const make = (key: Award['key'], title: string, values: readonly number[], unit: string): Award[] => {
    const who = leaders(values);
    return who.length === 0 ? [] : [{ key, title, names: who.map(nameOf), value: values[who[0]], unit }];
  };
  return {
    awards: [
      ...make('killer', 'Top killer', state.captures, 'kills'),
      ...make('lucky', 'Luckiest thrower', stats?.powers ?? [], 'power throws'),
      ...make('unlucky', 'Unluckiest', stats?.lost ?? [], 'coins lost'),
    ],
    totalThrows: (stats?.throws ?? []).reduce((a, b) => a + b, 0),
    turns: state.turnNumber,
  };
}
