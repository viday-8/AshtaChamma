import { isSafeCell } from './boardConfig';
import { isThreatenedCoin, opponentThreatCount } from './captureEngine';
import { legalMovesFor, legalOptions } from './movementEngine';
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

function chooseHard(state: GameState, seat: number, moves: Move[]): Move {
  let best = moves[0];
  let bestScore = -Infinity;
  for (const move of moves) {
    const coin = state.coins.find((c) => c.id === move.coinId);
    let score = move.to; // progress
    if (move.finishes) score += 1000;
    if (move.enters) score += 20;
    if (move.capturedCoinId) {
      const victim = state.coins.find((c) => c.id === move.capturedCoinId);
      score += 500 + (victim ? victim.pathIndex : 0);
    }
    if (isSafeCell(move.destinationId)) score += 150;
    else score -= 60 * opponentThreatCount(state, move.destinationId, seat);
    if (coin && isThreatenedCoin(state, coin) && !isSafeCell(move.destinationId)) {
      score += 80; // escaping a threatened cell
    }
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
