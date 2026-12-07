import { applyAction, createGame } from './gameEngine';
import { makeConfig, placeCoin } from './fixtures';
import type { GameState } from './types';

/** A seat whose coins have all come out once before (so a power number is a choice), with every coin at home. */
function allAtHome(): GameState {
  let game = createGame(makeConfig({ total: 2, humans: 2 }));
  for (let i = 0; i < 7; i++) game = placeCoin(game, `s0-c${i}`, { state: 'HOME', pathIndex: -1, everDrawn: true });
  return game;
}

const throwTest = (g: GameState, value: number) => {
  const r = applyAction(g, { type: 'THROW', seat: 0, source: { kind: 'test', value } });
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

describe('Numbers queued in one turn can be used in the order that works', () => {
  it('a 5 then a 4 with every coin at home: the 5 draws a coin and the 4 then moves it (the 4 is not thrown away)', () => {
    let game = throwTest(allAtHome(), 5); // power: throw again
    game = throwTest(game, 4);
    const log = game.log.map((l) => l.text).join(' | ');
    expect(log).not.toMatch(/has no move/);
    expect(log).toMatch(/drew 1 coin/);
    expect(log).toMatch(/moved coin \d+ 4 steps/);
    expect(game.pending).toEqual([]);
    const out = game.coins.filter((c) => c.seat === 0 && c.state === 'ON_BOARD');
    expect(out).toHaveLength(1);
    expect(out[0].pathIndex).toBe(4);
  });

  it('a number that nothing can ever make usable is still cancelled at once', () => {
    // Only a 4 is queued and every coin is at home: nothing to move, nothing to draw with a 4.
    const game = throwTest(allAtHome(), 4);
    expect(game.log.map((l) => l.text).join(' | ')).toMatch(/4 has no move/);
    expect(game.pending).toEqual([]);
  });
});

describe('A power number nothing can use gives no bonus throw', () => {
  /** Five coins at the centre, two waiting 4 steps from it, none at home: only a 4 (or less) can be used. */
  function nothingAtHome(): GameState {
    let game = createGame(makeConfig({ total: 2, humans: 2 }));
    for (let i = 0; i < 5; i++) game = placeCoin(game, `s0-c${i}`, { state: 'FINISHED', pathIndex: 48, everDrawn: true });
    game = placeCoin(game, 's0-c5', { state: 'ON_BOARD', pathIndex: 44, everDrawn: true });
    game = placeCoin(game, 's0-c6', { state: 'ON_BOARD', pathIndex: 44, everDrawn: true });
    return { ...game, captures: [6, 1] };
  }

  it.each([5, 6, 7, 11, 14])('a %i is cancelled at once and the turn passes (no throw again)', (value) => {
    const r = applyAction(nothingAtHome(), { type: 'THROW', seat: 0, source: { kind: 'test', value } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const log = r.state.log.map((l) => l.text).join(' | ');
    expect(log).toMatch(new RegExp(`${value} has no move`));
    expect(log).not.toMatch(/throws again/);
    expect(r.state.currentSeat).toBe(1);
    expect(r.state.pending).toEqual([]);
  });

  it('the same power number still gives a bonus throw when a coin is at home to draw', () => {
    let game = nothingAtHome();
    game = placeCoin(game, 's0-c4', { state: 'HOME', pathIndex: -1, everDrawn: true });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 5 } });
    expect(r.ok && r.state.log.map((l) => l.text).join(' | ')).toMatch(/throws again/);
    expect(r.ok && r.state.currentSeat).toBe(0);
  });

  it('a number already waiting can make a later power number usable (no bonus is lost)', () => {
    // Every coin at home: the first 5 draws, the second 5 can draw another, so both give bonus throws.
    let game = allAtHome();
    game = throwTest(game, 5);
    game = throwTest(game, 5);
    expect(game.currentSeat).toBe(0);
    expect(game.log.map((l) => l.text).join(' | ')).not.toMatch(/has no move/);
  });
});
