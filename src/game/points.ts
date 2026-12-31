import type { GameConfig, GameState } from './types';

/**
 * Timed games. A player may set a timer when setting up a game (none by default; at least 20 minutes).
 * When time is up, the player with the most GAME POINTS wins. Game points are not XP: they only decide a timed game,
 * they have no limit, and they only go up (a kill never takes points away from the victim).
 */
export const MIN_TIMER_MINUTES = 20;
export const MAX_TIMER_MINUTES = 480;
/** The choices offered as buttons (a player can also type any number of minutes from 20 up). */
export const TIMER_PRESETS = [20, 30, 45, 60];

/**
 * What earns game points in a timed or target game. Getting coins out and home is worth the most, and a kill is worth more the
 * further the killed coin had travelled (so killing a coin about to go home hurts).
 */
export const POINT_RULES = {
  /** For every step a coin moves along the track. */
  step: 1,
  /** For bringing a coin out of home onto the board. */
  draw: 10,
  /** For a kill: this much, plus one for every step the killed coin had travelled. */
  kill: 25,
  /** For bringing a coin into the pivot (the safe lane to the centre). */
  pivot: 15,
  /** For bringing a coin to the centre. */
  centre: 100,
  /** For a power throw (a number that gives another throw). */
  power: 3,
};

/** The points for a kill, given how far the killed coin had gone along its path (-1 or 0 at home). */
export const killPoints = (victimIndex: number): number => POINT_RULES.kill + Math.max(0, victimIndex);

export const MIN_TARGET_POINTS = 50;
export const MAX_TARGET_POINTS = 5000;
export const TARGET_PRESETS = [100, 200, 300, 500];

/** A typed or chosen target, made safe: a whole number from 50 to 5000, or null for no target. */
export function cleanTargetPoints(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number(raw.trim()) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isFinite(n)) return null;
  const whole = Math.floor(n);
  return whole >= MIN_TARGET_POINTS ? Math.min(MAX_TARGET_POINTS, whole) : null;
}

export const targetOf = (config: Pick<GameConfig, 'targetPoints'>): number | null => cleanTargetPoints(config.targetPoints);

/** A game that keeps game points: a timed game or a target game. */
export const isScored = (state: Pick<GameState, 'config'>): boolean => isTimed(state) || targetOf(state.config) !== null;

/** Which of the three modes a game is in (a target game may also have a time limit). */
export const modeOf = (config: GameConfig): 'standard' | 'timer' | 'target' =>
  targetOf(config) !== null ? 'target' : timeLimitMs(config) !== null ? 'timer' : 'standard';

/** A typed or chosen timer, made safe: a whole number of minutes from 20 to 480, or null for no timer. */
export function cleanTimerMinutes(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number(raw.trim()) : typeof raw === 'number' ? raw : NaN;
  if (!Number.isFinite(n)) return null;
  const whole = Math.floor(n);
  return whole >= MIN_TIMER_MINUTES ? Math.min(MAX_TIMER_MINUTES, whole) : null;
}

/** The time limit in milliseconds, or null when the game has no timer. */
export const timeLimitMs = (config: Pick<GameConfig, 'timerMinutes'>): number | null => {
  const minutes = cleanTimerMinutes(config.timerMinutes);
  return minutes === null ? null : minutes * 60_000;
};

export const isTimed = (state: Pick<GameState, 'config'>): boolean => timeLimitMs(state.config) !== null;

/**
 * The time a seat has used in a timed game: what was charged at each move, plus the running turn if it is this seat's turn.
 * Only the seat whose turn it is keeps counting; a paused or finished game stands still.
 */
export function seatTimeMs(state: GameState, seat: number, now: number): number {
  const base = state.seatMs?.[seat] ?? 0;
  if (seat !== state.currentSeat || state.paused || state.phase === 'GAME_OVER') return base;
  const since = state.turnSince ?? state.startedAt;
  return since === undefined ? base : base + Math.max(0, now - since);
}

/** A seat's game points so far (0 in a game saved before points existed). */
export const pointsOf = (state: Pick<GameState, 'points'>, seat: number): number => state.points?.[seat] ?? 0;

/**
 * The finishing order when time runs out: seats that had already finished keep their places, then the rest by points.
 * A tie goes to the seat with more coins at the centre, then more kills, then fewer coins lost, then the seat that
 * plays first.
 */
export function rankByPoints(state: GameState): number[] {
  const done = state.placings ?? [];
  const centre = (seat: number) => state.coins.filter((c) => c.seat === seat && c.state === 'FINISHED').length;
  const rest = state.config.seats
    .map((s) => s.seat)
    .filter((s) => !done.includes(s))
    .sort(
      (a, b) =>
        pointsOf(state, b) - pointsOf(state, a) ||
        // Equal points: the player who used less time wins.
        (state.seatMs?.[a] ?? 0) - (state.seatMs?.[b] ?? 0) ||
        centre(b) - centre(a) ||
        (state.captures[b] ?? 0) - (state.captures[a] ?? 0) ||
        (state.stats?.lost?.[a] ?? 0) - (state.stats?.lost?.[b] ?? 0) ||
        a - b,
    );
  return [...done, ...rest];
}

/** Points each seat just earned between two states, for the "+25" that floats at the name (steps alone are too small to show). */
export function pointEvents(prev: GameState, next: GameState): { seat: number; points: number }[] {
  const out: { seat: number; points: number }[] = [];
  for (const { seat } of next.config.seats) {
    const gained = pointsOf(next, seat) - pointsOf(prev, seat);
    if (gained >= POINT_RULES.draw) out.push({ seat, points: gained });
  }
  return out;
}
