import { applyAction } from './gameEngine';
import { makeGame, placeCoin } from './fixtures';
import { legalOptions, mustDraw } from './movementEngine';
import type { GameState } from './types';

/** All seven coins have been drawn once; two were killed and are back at home. Coin 0 is on the track. */
function drawnOnce(flag: boolean): GameState {
  let g = makeGame({ total: 2, humans: 1 });
  const f = flag ? { everDrawn: true } : {};
  g = placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: 5, ...f });
  g = placeCoin(g, 's0-c1', { state: 'ON_BOARD', pathIndex: 12, ...f });
  for (let i = 2; i < 5; i++) g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 2 + i, ...f });
  g = placeCoin(g, 's0-c5', { state: 'HOME', pathIndex: -1, ...f });
  g = placeCoin(g, 's0-c6', { state: 'HOME', pathIndex: -1, ...f });
  return { ...g, captures: [1, 0], phase: 'AWAIT_MOVE', pending: [6], turnThrows: [6], rolling: false };
}

describe('Drawing coins with a power number', () => {
  it('after every coin has been drawn once, a power number is the player\'s choice, not a forced draw', () => {
    const g = drawnOnce(true);
    expect(mustDraw(g, 0, 6)).toBe(false);
    const options = legalOptions(g, 0);
    expect(options.some((m) => m.draws)).toBe(true);
    expect(options.some((m) => !m.draws)).toBe(true);
  });

  it('a number with no legal move at all is cancelled, and the turn goes on', () => {
    let g = makeGame({ total: 2, humans: 1 });
    // Every coin at home, so a 2 (not a power number) can neither draw nor move.
    g = { ...g, phase: 'AWAIT_THROW' };
    const r = applyAction(g, { type: 'THROW', seat: 0, source: { kind: 'test', value: 2 } } as never);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.log.some((l) => l.text.includes('has no move, so it is cancelled'))).toBe(true);
      expect(r.state.currentSeat).not.toBe(0);
    }
  });
});
