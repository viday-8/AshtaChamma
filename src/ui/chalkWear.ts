import { idToCell } from '../game/coords';
import { routeOfSeat } from '../game/boardState';
import type { GameState } from '../game/types';

/**
 * Chalk wear. Every cell edge (a piece of chalk line) fades by 5% each time a coin crosses it.
 * When it falls to 50% it is drawn again in chalk, back to full strength.
 */
export const WEAR_STEP = 0.05;
export const REDRAW_AT = 0.5;

export interface EdgeWear {
  /** 1 = full chalk, down to REDRAW_AT. */
  fade: number;
  /** Counts redraws, so the redraw animation runs again each time. */
  redraw: number;
}

/**
 * The key of the chalk segment between two adjacent cells, or null when they are not
 * next to each other (for example the diagonal from C3 to the centre).
 *   v{c}-{r}: vertical segment on grid line c, beside row r
 *   h{r}-{c}: horizontal segment on grid line r, beside column c
 */
export function edgeKey(a: string, b: string): string | null {
  const A = idToCell(a);
  const B = idToCell(b);
  if (A.row === B.row && Math.abs(A.col - B.col) === 1) {
    return `v${Math.max(A.col, B.col)}-${A.row}`;
  }
  if (A.col === B.col && Math.abs(A.row - B.row) === 1) {
    return `h${Math.max(A.row, B.row)}-${A.col}`;
  }
  return null;
}

/** The chalk segments a coin crosses when it moves from one track index to another. */
export function crossedEdges(state: GameState, coinId: string, from: number, to: number): string[] {
  const coin = state.coins.find((c) => c.id === coinId);
  if (!coin) return [];
  const route = routeOfSeat(state.config, coin.seat);
  const keys: string[] = [];
  for (let i = Math.max(0, from); i < Math.min(to, route.length - 1); i++) {
    const key = edgeKey(route[i], route[i + 1]);
    if (key) keys.push(key);
  }
  return keys;
}

/** Applies one crossing to each edge. Edges that fall to 50% are redrawn. */
export function wearEdges(prev: Record<string, EdgeWear>, keys: string[]): Record<string, EdgeWear> {
  if (keys.length === 0) return prev;
  const next = { ...prev };
  for (const key of keys) {
    const cur = next[key] ?? { fade: 1, redraw: 0 };
    const fade = Math.round((cur.fade - WEAR_STEP) * 100) / 100;
    next[key] = fade <= REDRAW_AT ? { fade: 1, redraw: cur.redraw + 1 } : { fade, redraw: cur.redraw };
  }
  return next;
}
