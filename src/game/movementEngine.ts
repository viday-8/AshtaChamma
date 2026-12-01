import { isSafeCell } from './boardConfig';
import { canEnterWith, entryCountFor } from './entryEngine';
import { coinsOfSeat, coinsOnBoardAt, routeOfSeat } from './boardState';
import { CENTRE_ID } from './boardConfig';
import { FINISHED_INDEX, LAST_TRACK_INDEX, ROAMING_LAST_INDEX } from './pathConfig';
import type { ClientAction, Coin, GameState, Move } from './types';

/** How many home coins an entry throw would draw (0 when it is not an entry throw). */
export function drawCountFor(state: GameState, seat: number, value: number): number {
  const policy = state.config.entryPolicy;
  if (!canEnterWith(value, policy)) return 0;
  const home = coinsOfSeat(state, seat).filter((c) => c.state === 'HOME').length;
  return Math.min(entryCountFor(value, policy), home);
}

/** A player may enter the pivot area only after making at least one capture. */
export function canEnterPivot(state: GameState, seat: number): boolean {
  return state.captures[seat] > 0;
}

/** The furthest track index a coin of this seat may reach. */
export function maxIndexFor(state: GameState, seat: number): number {
  return canEnterPivot(state, seat) ? LAST_TRACK_INDEX : ROAMING_LAST_INDEX;
}

/** Values that, with only one coin left at home, bring that coin out and move it to an X. */
export const SINGLE_COIN_TO_SAFE_VALUES: readonly number[] = [11, 14];

/**
 * The safe (X-marked) track index nearest to a target index. Ties go forward.
 * Returns null when the route has no safe cell.
 */
export function nearestSafeIndex(route: readonly string[], target: number, maxIndex = LAST_TRACK_INDEX): number | null {
  let best: number | null = null;
  for (let i = 0; i <= maxIndex; i++) {
    if (!isSafeCell(route[i])) continue;
    if (best === null) {
      best = i;
      continue;
    }
    const d = Math.abs(i - target);
    const bestD = Math.abs(best - target);
    if (d < bestD || (d === bestD && i > best)) best = i;
  }
  return best;
}

/**
 * The draw move: home coins come out onto the home place (the seat's entry cell).
 * Entry cells are X-marked safe cells, so several of one player's coins may stand there.
 *
 * Special case: with exactly one coin left at home, an 11 or 14 brings that coin out and
 * moves it along the track to the nearest X cell.
 */
export function drawMove(state: GameState, seat: number, value: number): Move | null {
  const count = drawCountFor(state, seat, value);
  if (count === 0) return null;
  const route = routeOfSeat(state.config, seat);
  const entry = route[0];
  const homeCoins = coinsOfSeat(state, seat).filter((c) => c.state === 'HOME');

  if (homeCoins.length === 1 && SINGLE_COIN_TO_SAFE_VALUES.includes(value)) {
    const landing = nearestSafeIndex(route, value, maxIndexFor(state, seat));
    if (landing === null) return null;
    return {
      coinId: homeCoins[0].id,
      seat,
      from: -1,
      to: landing,
      destinationId: route[landing],
      enters: true,
      finishes: false,
      capturedCoinId: null,
      draws: [homeCoins[0].id],
    };
  }

  const drawn = homeCoins.slice(0, count);
  const occupants = coinsOnBoardAt(state, entry);
  let captured: string | null = null;
  if (!isSafeCell(entry)) {
    if (count > 1) return null;
    if (occupants.some((o) => o.seat === seat)) return null;
    captured = occupants.find((o) => o.seat !== seat)?.id ?? null;
  }
  return {
    coinId: drawn[0].id,
    seat,
    from: -1,
    to: 0,
    destinationId: entry,
    enters: true,
    finishes: false,
    capturedCoinId: captured,
    draws: drawn.map((c) => c.id),
  };
}

/** True when the player must draw before making any other move. */
export function mustDraw(state: GameState, seat: number, value: number): boolean {
  return state.config.entryPolicy.mustEnterFirst && drawMove(state, seat, value) !== null;
}

/**
 * Works out the move for one track coin with a given throw, or null.
 * Home coins never move directly: they come out with a draw move.
 */
export function computeMove(state: GameState, coin: Coin, value: number): Move | null {
  if (coin.state !== 'ON_BOARD') return null;

  const to = coin.pathIndex + value;
  // Without a capture, a coin cannot go past the roaming area into the pivot.
  if (!canEnterPivot(state, coin.seat) && to > ROAMING_LAST_INDEX) return null;
  if (to > LAST_TRACK_INDEX) {
    // Any throw that goes past C3 takes the coin into the centre D4.
    return {
      coinId: coin.id,
      seat: coin.seat,
      from: coin.pathIndex,
      to: FINISHED_INDEX,
      destinationId: CENTRE_ID,
      enters: false,
      finishes: true,
      capturedCoinId: null,
    };
  }

  const route = routeOfSeat(state.config, coin.seat);
  const destinationId = route[to];
  const occupants = coinsOnBoardAt(state, destinationId).filter((c) => c.id !== coin.id);

  if (isSafeCell(destinationId)) {
    // Safe cells: any mix of players may stand together, and nothing is captured.
    return {
      coinId: coin.id,
      seat: coin.seat,
      from: coin.pathIndex,
      to,
      destinationId,
      enters: false,
      finishes: false,
      capturedCoinId: null,
    };
  }

  // Normal cell: a player's own coin blocks the move.
  if (occupants.some((o) => o.seat === coin.seat)) return null;

  const opponent = occupants.find((o) => o.seat !== coin.seat) ?? null;
  return {
    coinId: coin.id,
    seat: coin.seat,
    from: coin.pathIndex,
    to,
    destinationId,
    enters: false,
    finishes: false,
    capturedCoinId: opponent ? opponent.id : null,
  };
}

/**
 * Every legal move for the throw: the draw (if the value is an entry value) and each
 * track coin that can move. If the draw is compulsory, it is the only move.
 */
export function legalMovesFor(state: GameState, seat: number, value: number): Move[] {
  const draw = drawMove(state, seat, value);
  if (draw && state.config.entryPolicy.mustEnterFirst) return [draw];
  const moves: Move[] = draw ? [draw] : [];
  for (const coin of coinsOfSeat(state, seat)) {
    const move = computeMove(state, coin, value);
    if (move) moves.push(move);
  }
  return moves;
}

/** The client action that carries out a move. */
export function actionForMove(move: Move): ClientAction {
  return move.draws ? { type: 'ENTER' } : { type: 'MOVE', coinId: move.coinId };
}
