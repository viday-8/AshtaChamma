import { applyAction } from './gameEngine';
import { FINISHED_INDEX } from './pathConfig';
import { makeGame, placeCoin } from './fixtures';
import type { GameState } from './types';

/** Seat 0 has six coins in the centre and its last coin on the track at the given index. */
function lastCoinAt(index: number): GameState {
  let g = makeGame({ total: 2, humans: 2 });
  g = { ...g, captures: [1, 1] };
  g = { ...g, coins: g.coins.map((c) => (c.seat === 0 ? { ...c, state: 'FINISHED' as const, pathIndex: FINISHED_INDEX, everDrawn: true } : c)) };
  return placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: index, everDrawn: true });
}
const throwTest = (g: GameState, value: number) => applyAction(g, { type: 'THROW', seat: 0, source: { kind: 'test', value } });

describe('No extra throw when the queued numbers already finish the last coin', () => {
  it('11 then 5 take a coin 16 boxes away to the centre: after the 5 there is no further throw', () => {
    const a = throwTest(lastCoinAt(FINISHED_INDEX - 16), 11);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.state.phase).toBe('AWAIT_THROW'); // 11 alone does not finish: the player throws again
    expect(a.state.currentSeat).toBe(0);
    const b = throwTest(a.state, 5);
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    // The two numbers finish the coin, so there is no third throw: the coin goes home (or the game ends).
    expect(b.state.phase === 'AWAIT_THROW' && b.state.currentSeat === 0).toBe(false);
  });

  it('a power number that cannot finish the coin still gives its extra throw', () => {
    const a = throwTest(lastCoinAt(FINISHED_INDEX - 30), 7);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.state.phase).toBe('AWAIT_THROW');
    expect(a.state.currentSeat).toBe(0);
  });
});

describe('The whole turn is cancelled when the queued numbers cannot all be used', () => {
  // The last coin is 8 boxes from the centre (index 40): 5 and 3 finish it; 5 and 4 cannot both be used.
  const start = () => lastCoinAt(FINISHED_INDEX - 8);

  it('5 then 4: each can be used alone, but not both, so nothing moves and the next player is up', () => {
    const a = throwTest(start(), 5);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.state.phase).toBe('AWAIT_THROW');
    expect(a.state.currentSeat).toBe(0);
    const b = throwTest(a.state, 4);
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.state.currentSeat).toBe(1);
    expect(b.state.coins.find((c) => c.id === 's0-c0')?.pathIndex).toBe(FINISHED_INDEX - 8);
    expect(b.state.log.some((l) => /cannot all be used, so the whole turn is cancelled/.test(l.text))).toBe(true);
  });

  it('5 then 3 can both be used (they finish the coin), so that turn is played', () => {
    const a = throwTest(start(), 5);
    if (!a.ok) throw new Error('throw failed');
    const b = throwTest(a.state, 3);
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.state.log.some((l) => /whole turn is cancelled/.test(l.text))).toBe(false);
  });
});
