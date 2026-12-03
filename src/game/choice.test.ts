import { applyAction } from './gameEngine';
import { makeGame, placeCoin } from './fixtures';
import { legalOptions } from './movementEngine';
import { chooseBotAction } from './botEngine';
import type { GameState } from './types';

/** A turn where the numbers are queued but not yet used: 11, 5 and 4 are waiting. */
function queued(): GameState {
  let g = makeGame({ total: 2, humans: 1 });
  g = placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: 3 });
  g = placeCoin(g, 's0-c1', { state: 'ON_BOARD', pathIndex: 8 });
  // No coins left at home, so power numbers may move board coins (draw-first rule).
  for (let i = 2; i < 7; i++) g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 20 + i });
  return { ...g, phase: 'AWAIT_MOVE', pending: [11, 5, 4], turnThrows: [11, 5, 4], rolling: false, lastThrow: { value: 4, faces: null, source: 'test' } };
}

describe('Choosing the number to move with', () => {
  it('the player may use any queued number, not only the first thrown', () => {
    const g = queued();
    const values = new Set(legalOptions(g, 0).map((m) => m.value));
    expect(values.has(4)).toBe(true);
    expect(values.has(5)).toBe(true);
  });

  it('using the 5 first leaves 11 and 4 still waiting', () => {
    const g = queued();
    const move = legalOptions(g, 0).find((m) => m.value === 5 && m.coinId === 's0-c1');
    expect(move).toBeDefined();
    const r = applyAction(g, { type: 'MOVE', seat: 0, coinId: 's0-c1', value: 5 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect([...r.state.pending].sort((a, b) => a - b)).toEqual([4, 11]);
      expect(r.state.phase).toBe('AWAIT_MOVE');
    }
  });

  it('a number that is not waiting cannot be used', () => {
    const r = applyAction(queued(), { type: 'MOVE', seat: 0, coinId: 's0-c0', value: 7 });
    expect(r.ok).toBe(false);
  });

  it('the bot chooses from every queued number', () => {
    const move = chooseBotAction(queued(), 0, () => 0.5);
    expect(move).not.toBeNull();
    expect([11, 5, 4]).toContain(move!.value);
  });
});

describe('Power numbers while coins are at home', () => {
  it('a power number draws automatically while a coin is at home (no choice, no moving)', () => {
    let g = makeGame({ total: 2, humans: 1 });
    for (let i = 0; i < 6; i++) g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 10 + i });
    const moves = legalOptions({ ...g, pending: [6], phase: 'AWAIT_MOVE' }, 0);
    expect(moves.every((m) => m.draws)).toBe(true);
  });

  it('before any coin has been drawn, a power number must draw (no choice)', () => {
    let g = makeGame({ total: 2, humans: 1 });
    for (let i = 0; i < 6; i++) g = placeCoin(g, `s0-c${i}`, { state: 'HOME', pathIndex: -1 });
    const moves = legalOptions({ ...g, pending: [5, 3], phase: 'AWAIT_MOVE' }, 0);
    expect(moves.filter((m) => m.value === 5).every((m) => m.draws)).toBe(true);
  });

  it('until all seven coins have been drawn once, a killed coin sent home is drawn automatically again', () => {
    let g = makeGame({ total: 2, humans: 1 });
    // c0 was drawn and then killed (home again). c6 has never been drawn.
    g = placeCoin(g, 's0-c0', { state: 'HOME', pathIndex: -1, everDrawn: true });
    for (let i = 1; i < 6; i++) g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 10 + i, everDrawn: true });
    const fives = legalOptions({ ...g, pending: [5, 3], phase: 'AWAIT_MOVE' }, 0).filter((m) => m.value === 5);
    expect(fives.length).toBeGreaterThan(0);
    expect(fives.every((m) => m.draws)).toBe(true);
  });

  it('once all seven coins have been drawn once, a killed coin sent home is NOT forced out by a power number', () => {
    let g = makeGame({ total: 2, humans: 1 });
    // c0 was drawn earlier and got killed, so it is home again. c1..c5 are running.
    g = placeCoin(g, 's0-c0', { state: 'HOME', pathIndex: -1, everDrawn: true });
    for (let i = 1; i < 6; i++) g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 10 + i, everDrawn: true });
    g = placeCoin(g, 's0-c6', { state: 'ON_BOARD', pathIndex: 30, everDrawn: true });
    const fives = legalOptions({ ...g, pending: [5, 3], phase: 'AWAIT_MOVE' }, 0).filter((m) => m.value === 5);
    // The player may draw the home coin, or move a running coin with the 5.
    expect(fives.some((m) => m.draws)).toBe(true);
    expect(fives.some((m) => !m.draws && m.coinId === 's0-c1')).toBe(true);
  });

  it('after a kill, a power number is still the player\'s choice (the returned coin is not auto-drawn)', () => {
    let g = makeGame({ total: 2, humans: 1 });
    g = placeCoin(g, 's0-c0', { state: 'HOME', pathIndex: -1, everDrawn: true });
    for (let i = 1; i < 6; i++) g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 10 + i, everDrawn: true });
    g = placeCoin(g, 's0-c6', { state: 'ON_BOARD', pathIndex: 30, everDrawn: true });
    // A 5 is a power number, so the player throws again; the normal 3 ends the throwing.
    const first = applyAction({ ...g, phase: 'AWAIT_THROW', rolling: true, pending: [], turnThrows: [] }, { type: 'THROW', seat: 0, source: { kind: 'test', value: 5 } });
    if (!first.ok) throw new Error(first.error);
    const r = applyAction(first.state, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.phase).toBe('AWAIT_MOVE');
      expect(r.state.coins.find((c) => c.id === 's0-c0')?.state).toBe('HOME');
      expect(r.state.coins.find((c) => c.id === 's0-c1')?.pathIndex).toBe(11);
    }
  });

  it('a single coin at home with 11 comes out and walks 6 steps to the nearest X (not the home place)', () => {
    let g = makeGame({ total: 2, humans: 1 });
    for (let i = 0; i < 6; i++) g = placeCoin(g, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 20 + i });
    const moves = legalOptions({ ...g, pending: [11], phase: 'AWAIT_MOVE' }, 0);
    expect(moves).toHaveLength(1);
    expect(moves[0].destinationId).toBe('A4'); // route index 6 is the first X cell from the home place
    expect(moves[0].to).toBe(6);
  });
});
