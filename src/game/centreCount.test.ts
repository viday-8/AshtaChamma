import { applyAction } from './gameEngine';
import { legalMovesFor } from './movementEngine';
import { FINISHED_INDEX } from './pathConfig';
import { makeGame, placeCoin } from './fixtures';
import type { GameState } from './types';

/** Seat 0 has six coins at the centre and one coin on the track at the given index. */
function lastCoinAt(index: number): GameState {
  let g = makeGame({ total: 2, humans: 2 });
  g = { ...g, captures: [1, 1] };
  g = {
    ...g,
    coins: g.coins.map((c) => (c.seat === 0 ? { ...c, state: 'FINISHED' as const, pathIndex: FINISHED_INDEX, everDrawn: true } : c)),
  };
  return placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: index, everDrawn: true });
}

const throwTest = (g: GameState, value: number) =>
  applyAction(g, { type: 'THROW', seat: 0, source: { kind: 'test', value } });

describe('The last coin near the centre counts every box', () => {
  it('a coin 4 boxes from the centre: 4 finishes, 2 then 2 finishes, 3 and anything bigger have no move', () => {
    const g = lastCoinAt(44); // C5: C4, C3, D3, D4
    expect(legalMovesFor(g, 0, 4)[0]?.finishes).toBe(true);
    expect(legalMovesFor(g, 0, 2)[0]?.to).toBe(46);
    expect(legalMovesFor(g, 0, 3)).toHaveLength(0); // would stop on D3
    for (const v of [5, 6, 7, 11, 14]) expect(legalMovesFor(g, 0, v)).toHaveLength(0);
  });

  it('after 2, the coin needs exactly 2 more', () => {
    const g = lastCoinAt(46);
    expect(legalMovesFor(g, 0, 2)[0]?.finishes).toBe(true);
    for (const v of [3, 4, 5, 6, 7, 11, 14]) expect(legalMovesFor(g, 0, v)).toHaveLength(0);
  });

  it('a normal throw that is too big is cancelled and the turn passes on', () => {
    const r = throwTest(lastCoinAt(44), 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.currentSeat).toBe(1);
    expect(r.state.coins.find((c) => c.id === 's0-c0')?.pathIndex).toBe(44);
    expect(r.state.log.some((l) => /3 has no move, so it is cancelled/.test(l.text))).toBe(true);
  });

  it('a power throw that is too big is cancelled, and the player still gets the extra throw', () => {
    const first = throwTest(lastCoinAt(44), 7);
    expect(first.ok && first.state.phase).toBe('AWAIT_THROW');
    if (!first.ok) return;
    const second = applyAction(first.state, { type: 'THROW', seat: 0, source: { kind: 'test', value: 4 } });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    // The 7 is cancelled and the 4 takes the last coin to the centre.
    expect(second.state.coins.find((c) => c.id === 's0-c0')?.state).toBe('FINISHED');
  });
});

describe('With several coins near the centre, a number that fits none of them is cancelled', () => {
  /** Seat 0: five coins at the centre, one coin 4 boxes away and one coin 2 boxes away. */
  function twoLeft(): GameState {
    let g = makeGame({ total: 2, humans: 2 });
    g = { ...g, captures: [1, 1] };
    g = {
      ...g,
      coins: g.coins.map((c) => (c.seat === 0 ? { ...c, state: 'FINISHED' as const, pathIndex: FINISHED_INDEX, everDrawn: true } : c)),
    };
    g = placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: 44, everDrawn: true });
    return placeCoin(g, 's0-c1', { state: 'ON_BOARD', pathIndex: 46, everDrawn: true });
  }

  it('every number bigger than the steps left for any coin has no move, power or normal', () => {
    const g = twoLeft();
    for (const v of [3, 5, 6, 7, 11, 14]) expect(legalMovesFor(g, 0, v), `number ${v}`).toHaveLength(0);
    expect(legalMovesFor(g, 0, 4)).toHaveLength(1); // only the coin 4 away
    expect(legalMovesFor(g, 0, 2)).toHaveLength(2); // the coin 2 away, or the other one a little closer
  });

  it('a throw of 7 is cancelled by itself, and then the next throw can still be used', () => {
    const first = throwTest(twoLeft(), 7);
    expect(first.ok && first.state.phase).toBe('AWAIT_THROW'); // a power number: throw again
    if (!first.ok) return;
    const second = applyAction(first.state, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    // Neither the 7 nor the 3 fits any coin: both are cancelled and the turn passes on
    expect(second.state.currentSeat).toBe(1);
    expect(second.state.log.filter((l) => /so it is cancelled/.test(l.text))).toHaveLength(2);
  });
});

