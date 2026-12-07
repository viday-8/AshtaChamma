import type { ReportStep } from '../net/telemetryTypes';
import type { Coin, GameState, Move } from '../game/types';
import { HOME_SIDE_TURNS, type HomeSide } from '../game/boardConfig';
import { BEFORE_CENTRE_INDEX, FINISHED_INDEX, routeForSide } from '../game/pathConfig';
import { cellToId, idToCell, rotateCell } from '../game/coords';

/**
 * A short memory of what the app did: screens opened, moves offered, the move chosen, and how the
 * game answered. A bug report attaches the last 20 of these, so the problem can be followed step by
 * step. It lives only in this tab's memory until a person chooses to send a report.
 */
const MAX_KEPT = 60;
export const REPORT_STEPS = 20;

interface Kept {
  at: number;
  clock?: string;
  kind: ReportStep['kind'];
  text: string;
  detail?: string;
}

let kept: Kept[] = [];

export function recordStep(kind: ReportStep['kind'], text: string, detail?: string, now: number = Date.now()): void {
  const clock = currentClock();
  kept.push({ at: now, ...(clock ? { clock } : {}), kind, text: text.slice(0, 400), ...(detail ? { detail: detail.slice(0, 3000) } : {}) });
  if (kept.length > MAX_KEPT) kept = kept.slice(kept.length - MAX_KEPT);
}

/** The game clock as text, while a game is on screen (set by the game screen). */
let clockProvider: (() => string | undefined) | null = null;

export function setClockProvider(provider: (() => string | undefined) | null): void {
  clockProvider = provider;
}

export function currentClock(): string | undefined {
  try {
    return clockProvider?.();
  } catch {
    return undefined;
  }
}

export function clearSteps(): void {
  kept = [];
}

/** The last `count` steps, numbered, with the time of each counted from the first of them. */
export function lastSteps(count: number = REPORT_STEPS): ReportStep[] {
  const slice = kept.slice(-count);
  const t0 = slice[0]?.at ?? 0;
  return slice.map((s, i) => ({ n: i + 1, at: s.at - t0, ...(s.clock ? { clock: s.clock } : {}), kind: s.kind, text: s.text, ...(s.detail ? { detail: s.detail } : {}) }));
}

/* ───────── Describing the game in plain words (without anyone's name) ───────── */

/** Replaces each player's name with "Seat N", so a report holds no names. */
function anonymise(text: string, state: GameState): string {
  let out = text;
  for (const seat of state.config.seats) {
    const name = seat.name.trim();
    if (name.length > 0) out = out.split(name).join(`Seat ${seat.seat + 1}`);
  }
  return out;
}

const coinLabel = (id: string) => `coin ${Number(id.split('-c')[1] ?? 0) + 1}`;

/** One legal move as a short sentence. */
export function describeMove(move: Move): string {
  if (move.draws) return `draw ${move.draws.length} coin${move.draws.length === 1 ? '' : 's'} with ${move.value}`;
  const what = move.finishes ? 'reach the centre' : move.capturedCoinId ? `kill on ${move.destinationId}` : `go to ${move.destinationId}`;
  return `${coinLabel(move.coinId)} ${what} with ${move.value} (index ${move.from} to ${move.to})`;
}

export function describeOptions(moves: Move[]): string {
  return moves.length === 0 ? 'no legal move' : moves.map(describeMove).join('; ');
}

/** The board box (like "D5") a step on a player's route sits on. The box before the centre is D3 turned to that side. */
function boxAt(side: HomeSide, index: number): string {
  if (index === BEFORE_CENTRE_INDEX) return cellToId(rotateCell(idToCell('D3'), HOME_SIDE_TURNS[side]));
  return routeForSide(side)[index] ?? '?';
}

/** Where one coin is, in words: home, a box with its step number, or the centre. */
export function describeCoinPlace(coin: Coin, side: HomeSide): string {
  if (coin.state === 'HOME' || coin.pathIndex < 0) return 'home';
  if (coin.state === 'FINISHED' || coin.pathIndex >= FINISHED_INDEX) return 'centre';
  return `${boxAt(side, coin.pathIndex)} (step ${coin.pathIndex})`;
}

/** Every coin of every player, with its box: "Seat 1: coin 1 D5 (step 12), coin 2 home; Seat 2: ...". */
export function describePositions(state: GameState): string {
  return state.config.seats
    .map((seat) => {
      const coins = state.coins
        .filter((c) => c.seat === seat.seat)
        .map((c) => `${coinLabel(c.id)} ${describeCoinPlace(c, seat.side)}`)
        .join(', ');
      return `Seat ${seat.seat + 1} [${seat.side}]: ${coins}`;
    })
    .join('; ');
}

/** The situation in one line: whose turn, what phase, which numbers are waiting. */
export function describeSituation(state: GameState): string {
  const seat = state.config.seats[state.currentSeat];
  return `Seat ${state.currentSeat + 1} (${seat?.kind ?? '?'}), phase ${state.phase}, numbers waiting [${state.pending.join(', ')}], thrown this turn [${state.turnThrows.join(', ')}], version ${state.version}. Coins: ${describePositions(state)}`;
}

/** Which coins stand in each box: { "D5": ["Seat 1 coin 2", "Seat 3 coin 1"] }. Boxes with no coin are left out. */
function boxOccupants(state: GameState): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const c of state.coins) {
    if (c.state !== 'ON_BOARD') continue;
    const seat = state.config.seats.find((s) => s.seat === c.seat);
    if (!seat) continue;
    (out[boxAt(seat.side, c.pathIndex)] ??= []).push(`Seat ${c.seat + 1} ${coinLabel(c.id)}`);
  }
  return out;
}

/** A compact JSON copy of the game for a report: positions, counts, the last log lines. No names. */
export function describeGame(state: GameState): string {
  const coins = state.config.seats.map((seat) => ({
    seat: seat.seat + 1,
    kind: seat.kind,
    side: seat.side,
    home: state.coins.filter((c) => c.seat === seat.seat && c.state === 'HOME').length,
    onTrack: state.coins.filter((c) => c.seat === seat.seat && c.state === 'ON_BOARD').map((c) => c.pathIndex),
    coins: Object.fromEntries(state.coins.filter((c) => c.seat === seat.seat).map((c) => [coinLabel(c.id), describeCoinPlace(c, seat.side)])),
    centre: state.coins.filter((c) => c.seat === seat.seat && c.state === 'FINISHED').length,
    kills: state.captures[seat.seat] ?? 0,
  }));
  return JSON.stringify(
    {
      phase: state.phase,
      currentSeat: state.currentSeat + 1,
      pending: state.pending,
      turnThrows: state.turnThrows,
      rolling: state.rolling,
      owedExtraThrow: state.owed,
      version: state.version,
      turn: state.turnNumber,
      pivotEntries: state.pivotEntries,
      placings: state.placings,
      teamMode: state.config.teamMode,
      positions: describePositions(state),
      boxes: boxOccupants(state),
      players: coins,
      lastLog: state.log.slice(-12).map((l) => anonymise(l.text, state)),
    },
    null,
    1,
  );
}

/** A log line with player names removed, for the steps list. */
export function anonymiseLine(text: string, state: GameState): string {
  return anonymise(text, state);
}

/* ───────── The game currently on screen, for a report sent from inside a game ───────── */

let snapshotProvider: (() => string | null) | null = null;

export function setSnapshotProvider(provider: (() => string | null) | null): void {
  snapshotProvider = provider;
}

export function currentSnapshot(): string | undefined {
  try {
    return snapshotProvider?.() ?? undefined;
  } catch {
    return undefined;
  }
}
