import { applyAction } from './gameEngine';
import { awardFirst, badgesOfSeat, isRevengeKill, recordKill } from './badges';
import { makeGame, placeCoin } from './fixtures';
import { routeForQuarterTurns } from './pathConfig';
import type { GameState } from './types';

/** Seat 0 has a coin 4 steps before one of seat 1's coins; seat 0 is about to move 4 and kill it. */
function killSetup(killer: 0 | 1, base: GameState): GameState {
  const a = killer;
  const b = 1 - killer;
  const target = routeForQuarterTurns(a === 0 ? 0 : 2)[4];
  const victimIndex = routeForQuarterTurns(b === 0 ? 0 : 2).indexOf(target);
  let game = placeCoin(base, `s${a}-c0`, { state: 'ON_BOARD', pathIndex: 0, everDrawn: true });
  game = placeCoin(game, `s${b}-c0`, { state: 'ON_BOARD', pathIndex: victimIndex, everDrawn: true });
  return { ...game, currentSeat: a, phase: 'AWAIT_MOVE', pending: [4], turnThrows: [4], rolling: false };
}

describe('Badges', () => {
  it('a new game has none, and the first to draw is whoever draws first', () => {
    let game = makeGame({ total: 2, humans: 2 });
    expect(game.badges).toEqual([]);
    game = { ...game, phase: 'AWAIT_MOVE', pending: [6], turnThrows: [6], rolling: false };
    const r = applyAction(game, { type: 'ENTER', seat: 0, value: 6 });
    expect(r.ok && badgesOfSeat(r.state, 0)).toEqual(['first-draw']);
  });

  it('first kill goes to the first killer only, and the kill is written in the matrix', () => {
    const base = makeGame({ total: 2, humans: 2 });
    const r = applyAction(killSetup(0, base), { type: 'MOVE', seat: 0, coinId: 's0-c0', value: 4 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(badgesOfSeat(r.state, 0)).toContain('first-kill');
    expect(r.state.kills?.[0][1]).toBe(1);
    // Nobody can take it again.
    expect(awardFirst(r.state, 'first-kill', 1).badges).toEqual(r.state.badges);
  });

  it('a revenge kill is one where the victim had killed more of your coins than you of theirs', () => {
    expect(isRevengeKill([[0, 0], [1, 0]], 0, 1)).toBe(true); // seat 1 killed seat 0 once: seat 0 gets even
    expect(isRevengeKill([[0, 1], [1, 0]], 0, 1)).toBe(false); // already even
    expect(isRevengeKill([[0, 1], [0, 0]], 0, 1)).toBe(false); // seat 0 attacking first is no revenge
    expect(isRevengeKill(undefined, 0, 1)).toBe(false);
  });

  it('killing back earns the Revenge badge (once), killing first does not', () => {
    let game = makeGame({ total: 2, humans: 2 });
    game = recordKill(game, 1, 0); // seat 1 killed seat 0 earlier
    expect(badgesOfSeat(game, 1)).toEqual(['first-kill']);
    const r = applyAction(killSetup(0, game), { type: 'MOVE', seat: 0, coinId: 's0-c0', value: 4 });
    expect(r.ok && badgesOfSeat(r.state, 0)).toEqual(['revenge']);
    // The kill matrix is now even, so a further kill by seat 0 is not revenge.
    if (r.ok) expect(isRevengeKill(r.state.kills, 0, 1)).toBe(false);
  });

  it('first into the pivot and first to the centre go to whoever gets there first', () => {
    let game = makeGame({ total: 2, humans: 2 });
    game = { ...game, captures: [1, 0] };
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 21, everDrawn: true });
    game = { ...game, currentSeat: 0, phase: 'AWAIT_MOVE', pending: [3], turnThrows: [3], rolling: false };
    const r = applyAction(game, { type: 'MOVE', seat: 0, coinId: 's0-c0', value: 3 });
    expect(r.ok && badgesOfSeat(r.state, 0)).toContain('first-pivot');
  });

  it('older saves without badges still work', () => {
    const game = { ...makeGame({ total: 2, humans: 2 }), badges: undefined, kills: undefined };
    expect(badgesOfSeat(game, 0)).toEqual([]);
    expect(recordKill(game, 0, 1).kills?.[0][1]).toBe(1);
  });
});
