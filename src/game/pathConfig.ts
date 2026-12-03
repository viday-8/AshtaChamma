import { CENTRE_ID, HOME_SIDE_TURNS, type HomeSide } from './boardConfig';
import { cellToId, idToCell, isValidCellId, normaliseTurns, rotateCell } from './coords';

/** Player 1 route, confirmed by the game owner (PRD section 6.6). Do not edit. */
export const PLAYER_1_PATH: readonly string[] = [
  'D1', 'C1', 'B1', 'A1',
  'A2', 'A3', 'A4', 'A5', 'A6', 'A7',
  'B7', 'C7', 'D7', 'E7', 'F7', 'G7',
  'G6', 'G5', 'G4', 'G3', 'G2', 'G1',
  'F1', 'E1',
  'F2', 'F3', 'F4', 'F5', 'F6',
  'E6', 'D6', 'C6', 'B6',
  'B5', 'B4', 'B3', 'B2',
  'C2', 'D2', 'E2',
  'E3', 'E4', 'E5',
  'D5', 'C5', 'C4', 'C3',
];

export const ROUTE_LENGTH = PLAYER_1_PATH.length; // 47 track cells
export const LAST_TRACK_INDEX = ROUTE_LENGTH - 1; // index of C3
/**
 * Every box counts as one step, so the centre is two boxes past C3: C3, then D3, then D4 (the centre).
 * D3 is counted in the steps but a coin never stops on it: from C3 the centre needs exactly 2.
 */
export const BEFORE_CENTRE_INDEX = ROUTE_LENGTH; // D3 for Player 1 (not a stopping place)
/** pathIndex used for a coin that has reached the centre (D4). */
export const FINISHED_INDEX = ROUTE_LENGTH + 1;

/**
 * Roaming area: the outer ring. Track indices 0..23 (D1 round to E1).
 * Pivot area: the inner 5x5. A coin enters it at index 24 (F2 for Player 1), only after its
 * player has made at least one capture. Then it follows the inner ring to C3 and the centre.
 */
export const ROAMING_LAST_INDEX = 23; // E1 for Player 1
export const PIVOT_ENTRY_INDEX = 24; // F2 for Player 1

export const PLAYER_1_START = PLAYER_1_PATH[0];
export const PLAYER_1_END = PLAYER_1_PATH[LAST_TRACK_INDEX];

export function rotatePath(path: readonly string[], quarterTurns: number): string[] {
  const turns = normaliseTurns(quarterTurns);
  return path.map((id) => cellToId(rotateCell(idToCell(id), turns)));
}

const routeCache = new Map<number, readonly string[]>();

/**
 * Route for a home side, derived by rotating Player 1's route.
 * PENDING GATE G4: the rotation relationship is the PRD's expectation and is
 * validated by tests, but the owner has not yet confirmed it.
 */
export function routeForQuarterTurns(quarterTurns: number): readonly string[] {
  const turns = normaliseTurns(quarterTurns);
  let route = routeCache.get(turns);
  if (!route) {
    route = Object.freeze(rotatePath(PLAYER_1_PATH, turns));
    routeCache.set(turns, route);
  }
  return route;
}

export function routeForSide(side: HomeSide): readonly string[] {
  return routeForQuarterTurns(HOME_SIDE_TURNS[side]);
}

/** Returns a list of problems. An empty list means the route is valid. */
export function validateRoute(
  path: readonly string[],
  expect: { start?: string; end?: string } = {},
): string[] {
  const problems: string[] = [];
  if (path.length !== ROUTE_LENGTH) {
    problems.push(`Route has ${path.length} cells, expected ${ROUTE_LENGTH}.`);
  }
  const seen = new Set<string>();
  for (const id of path) {
    if (!isValidCellId(id)) {
      problems.push(`Invalid cell id ${id}.`);
      continue;
    }
    if (seen.has(id)) problems.push(`Duplicate cell ${id}.`);
    seen.add(id);
    if (id === CENTRE_ID) problems.push(`Track must not include the centre ${CENTRE_ID}.`);
  }
  if (expect.start !== undefined && path[0] !== expect.start) {
    problems.push(`Route starts at ${path[0]}, expected ${expect.start}.`);
  }
  if (expect.end !== undefined && path[path.length - 1] !== expect.end) {
    problems.push(`Route ends at ${path[path.length - 1]}, expected ${expect.end}.`);
  }
  return problems;
}
