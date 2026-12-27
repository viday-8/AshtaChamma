import { applyAction } from './gameEngine';
import { makeGame, placeCoin } from './fixtures';
import { legalMovesFor } from './movementEngine';
import type { GameState } from './types';

/** Seat 0 holds a 4; some square four ahead of s0-c0 holds a coin of seat 1 that the 4 would kill. */
function withKillChance(): GameState | null {
  for (let j = 0; j < 47; j++) {
    let g = makeGame({ total: 2, humans: 2 });
    g = placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: 3 });
    g = placeCoin(g, 's0-c1', { state: 'ON_BOARD', pathIndex: 12 });
    for (let i = 2; i < 7; i++) g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 20 + i });
    g = placeCoin(g, 's1-c0', { state: 'ON_BOARD', pathIndex: j });
    const ready: GameState = { ...g, phase: 'AWAIT_MOVE', pending: [4], turnThrows: [4], rolling: false, lastThrow: { value: 4, faces: null, source: 'test' } };
    if (legalMovesFor(ready, 0, 4).some((m) => m.coinId === 's0-c0' && m.capturedCoinId)) return ready;
  }
  return null;
}

describe('A missed kill', () => {
  it('is written in the log when a person had a kill with the number and moved another coin', () => {
    const g = withKillChance();
    expect(g).not.toBeNull();
    const other = legalMovesFor(g!, 0, 4).find((m) => !m.capturedCoinId)!;
    const r = applyAction(g!, { type: 'MOVE', seat: 0, coinId: other.coinId, value: 4 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.log.some((e) => /missed killing .+'s coin \d+\.$/.test(e.text))).toBe(true);
  });

  it('is not written when the kill is taken', () => {
    const g = withKillChance()!;
    const r = applyAction(g, { type: 'MOVE', seat: 0, coinId: 's0-c0', value: 4 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.log.some((e) => /missed killing/.test(e.text))).toBe(false);
  });
});
