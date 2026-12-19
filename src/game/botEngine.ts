import { isSafeCell } from './boardConfig';
import { isThreatenedCoin } from './captureEngine';
import { routeOfSeat } from './boardState';
import { ENTRY_VALUES } from './entryEngine';
import { POWER_THROWS, SCORE_MAPPING } from './seedEngine';
import { legalMovesFor, legalOptions, maxIndexFor } from './movementEngine';
import { finishedCount } from './winEngine';
import { COINS_PER_SEAT } from './playerConfig';
import type { GameState, Move, ThrowSource } from './types';
import { rollSeeds } from './seedEngine';

/**
 * Bots use the same engine and legal-move list as humans (PRD section 8).
 * They only choose among legal moves.
 *
 * easy:   random legal move
 * normal: PRD priority order
 * hard:   scores each legal move by safety and progress
 */

type Rand = () => number;

function pick<T>(items: readonly T[], rand: Rand): T {
  return items[Math.floor(rand() * items.length)];
}

/** Bots throw the seeds, the same as players. */
export function chooseBotThrow(_state: GameState, rand: Rand = Math.random): ThrowSource {
  return { kind: 'seeds', faces: rollSeeds(rand) };
}

/** The bot's move among every legal option (any of the numbers still to use). */
export function chooseBotAction(state: GameState, seat: number, rand: Rand = Math.random): Move | null {
  const moves = legalOptions(state, seat);
  if (moves.length === 0) return null;
  return pickFromOptions(state, seat, moves, rand);
}

export function chooseBotMove(state: GameState, seat: number, value: number, rand: Rand = Math.random): Move | null {
  const moves = legalMovesFor(state, seat, value);
  if (moves.length === 0) return null;
  return pickFromOptions(state, seat, moves, rand);
}

function pickFromOptions(state: GameState, seat: number, moves: Move[], rand: Rand): Move {
  const level = state.config.seats[seat]?.botLevel ?? 'mixed';
  if (level === 'easy') return pick(moves, rand);
  if (level === 'hard') return chooseHard(state, seat, moves);
  if (level === 'mixed') return chooseMixed(state, seat, moves);
  return choosePriority(state, seat, moves, rand);
}

/**
 * The default bot: a strategic mix. A winning move comes first, then captures. Every other
 * choice is scored the Hard way (safety, progress, escaping threats), so it plays like a careful
 * human, not a list.
 */
function chooseMixed(state: GameState, seat: number, moves: Move[]): Move {
  const winning = moves.find((m) => m.finishes && finishedCount(state, seat) + 1 >= COINS_PER_SEAT);
  if (winning) return winning;
  return chooseHard(state, seat, moves);
}

function choosePriority(state: GameState, seat: number, moves: Move[], rand: Rand): Move {
  const winning = moves.find((m) => m.finishes && finishedCount(state, seat) + 1 >= COINS_PER_SEAT);
  if (winning) return winning;

  const captures = moves.filter((m) => m.capturedCoinId);
  if (captures.length) return furthest(captures);

  const vulnerable = moves.filter((m) => {
    const coin = state.coins.find((c) => c.id === m.coinId);
    return coin !== undefined && isThreatenedCoin(state, coin) && !m.enters && !m.finishes;
  });
  if (vulnerable.length) return furthest(vulnerable);

  const safe = moves.filter((m) => isSafeCell(m.destinationId) && !m.enters);
  if (safe.length) return furthest(safe);

  const advancing = moves.filter((m) => !m.enters);
  if (advancing.length) return furthest(advancing);

  return pick(moves, rand);
}

/* ─────────────── The thinking bot (Mixed and Hard) ───────────────
 * It reasons like a careful human, using only the legal moves it is given:
 *   - it takes kills (a kill is worth a lot, and the first kill opens the way to the centre),
 *   - it keeps its coins safe: it prefers X cells and cells no opponent can reach, and it runs from danger,
 *   - it hunts: it moves into range behind opponent coins, best of all from a safe cell (a trap),
 *   - it brings coins out, and only then pushes forward.
 * "Range" is worked out from how likely each throw is (seven seeds: 3 and 4 are the common ones).
 */

/** Chance of each throw, from the seven seeds (each cream with a half chance). */
const THROW_CHANCE: Record<number, number> = (() => {
  const choose = [1, 7, 21, 35, 35, 21, 7, 1];
  const out: Record<number, number> = {};
  for (let k = 0; k <= 7; k++) out[SCORE_MAPPING[k]] = choose[k] / 128;
  return out;
})();
const POWER_VALUES = POWER_THROWS;
const MAX_RANGE = 24;

/** Chance of covering exactly d steps in one turn, counting power throws that give another go. */
const HIT: number[] = (() => {
  const h: number[] = new Array(MAX_RANGE + 1).fill(0);
  for (let d = 1; d <= MAX_RANGE; d++) {
    let p = THROW_CHANCE[d] ?? 0;
    for (const v of POWER_VALUES) if (v < d) p += (THROW_CHANCE[v] ?? 0) * h[d - v];
    h[d] = Math.min(1, p);
  }
  return h;
})();

/** Chance that an opponent entry throw (a power number) can put a home coin on its start cell. */
const ENTER_CHANCE = ENTRY_VALUES.reduce((sum, v) => sum + (THROW_CHANCE[v] ?? 0), 0);

function coinWorth(index: number): number {
  return index + 12; // the steps already walked, plus the cost of bringing a coin out again
}

/** Chance that some opponent lands on this cell in their next turn (a coin in `ignore` is taken as gone). */
function riskAt(state: GameState, cellId: string, seat: number, ignore: string | null): number {
  if (isSafeCell(cellId)) return 0;
  let stay = 1;
  for (const other of state.config.seats) {
    if (other.seat === seat) continue;
    const route = routeOfSeat(state.config, other.seat);
    const limit = maxIndexFor(state, other.seat);
    let hasHome = false;
    for (const coin of state.coins) {
      if (coin.seat !== other.seat || coin.id === ignore) continue;
      if (coin.state === 'HOME') hasHome = true;
      if (coin.state !== 'ON_BOARD') continue;
      for (let d = 1; d <= MAX_RANGE; d++) {
        const target = coin.pathIndex + d;
        if (target > limit) break;
        if (route[target] === cellId) {
          stay *= 1 - HIT[d];
          break;
        }
      }
    }
    if (hasHome && route[0] === cellId) stay *= 1 - ENTER_CHANCE;
  }
  return 1 - stay;
}

/** How much a move at `fromIndex` for this seat could win next turn: opponent coins in range ahead of it. */
function huntValue(state: GameState, seat: number, toIndex: number, ignoreCoin: string, takenVictim: string | null): number {
  const route = routeOfSeat(state.config, seat);
  const limit = maxIndexFor(state, seat);
  let value = 0;
  for (const victim of state.coins) {
    if (victim.seat === seat || victim.state !== 'ON_BOARD' || victim.id === takenVictim) continue;
    const cell = routeOfSeat(state.config, victim.seat)[victim.pathIndex];
    if (!cell || isSafeCell(cell)) continue;
    const t = route.indexOf(cell);
    const d = t - toIndex;
    if (d < 1 || d > MAX_RANGE || t > limit) continue;
    // Another of my coins already sitting behind it covers the same victim: no need to count it twice.
    value += HIT[d] * coinWorth(victim.pathIndex);
  }
  void ignoreCoin;
  return value;
}

function chooseHard(state: GameState, seat: number, moves: Move[]): Move {
  const route = routeOfSeat(state.config, seat);
  const firstKillNeeded = state.captures[seat] === 0;
  let best = moves[0];
  let bestScore = -Infinity;
  for (const move of moves) {
    const coin = state.coins.find((c) => c.id === move.coinId);
    const worth = coinWorth(move.to);
    let score = 0;

    if (move.finishes) {
      score += finishedCount(state, seat) + 1 >= COINS_PER_SEAT ? 10000 : 500;
    } else if (move.draws) {
      // Bringing coins out: more coins in play means more choices. The start cell is an X, so it is safe.
      score += 30 + 12 * move.draws.length;
    } else {
      score += (move.to - move.from) * 1.2; // progress
    }

    if (move.capturedCoinId) {
      const victim = state.coins.find((c) => c.id === move.capturedCoinId);
      score += 320 + (victim ? coinWorth(victim.pathIndex) * 1.5 : 0) + 45; // the kill, and the extra throw it gives
      if (firstKillNeeded) score += 160; // the first kill opens the way to the centre
    }

    if (!move.finishes) {
      const destination = move.draws ? route[0] : move.destinationId;
      const risk = riskAt(state, destination, seat, move.capturedCoinId);
      score -= risk * worth * 1.6;
      // Running from danger: a coin that is in range of an opponent now, and is leaving.
      if (coin && coin.state === 'ON_BOARD' && !move.draws) {
        const here = route[coin.pathIndex];
        const dangerHere = here ? riskAt(state, here, seat, null) : 0;
        score += dangerHere * coinWorth(coin.pathIndex) * 1.6;
      }
      // Hunting, and traps: being just behind an opponent's coin, worth most from an X cell (nothing can hit us there).
      if (!move.draws && coin) {
        const hunt = huntValue(state, seat, move.to, coin.id, move.capturedCoinId);
        score += hunt * (isSafeCell(destination) ? 0.95 : 0.6) * (firstKillNeeded ? 1.4 : 1);
      }
      if (isSafeCell(destination) && !move.draws) score += 6; // an X cell is a small reward on its own
    }

    // Do not walk into the pivot lane for nothing before a kill is possible: the coin would just wait there.
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

function furthest(moves: Move[]): Move {
  return moves.reduce((a, b) => (b.to > a.to ? b : a));
}
