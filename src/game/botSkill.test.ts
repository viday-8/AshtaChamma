import { chooseBotMove } from './botEngine';
import { makeGame, placeCoin } from './fixtures';
import { isSafeCell } from './boardConfig';
import { routeForQuarterTurns } from './pathConfig';
import type { GameState } from './types';

const R0 = routeForQuarterTurns(0); // seat 0 (human)
const R1 = routeForQuarterTurns(2); // seat 1 (bot, across the board)

function base(): GameState {
  let g = makeGame({ total: 2, humans: 1, botLevel: 'hard' });
  // Every coin starts at home. Give both sides a first kill so nothing is held back at the pivot.
  g = { ...g, captures: [1, 1], currentSeat: 1, phase: 'AWAIT_MOVE', rolling: false, pending: [3], lastThrow: { value: 3, faces: null, source: 'test' } };
  return g;
}
const on = (g: GameState, id: string, index: number) => placeCoin(g, id, { state: 'ON_BOARD', pathIndex: index, everDrawn: true });

describe('The thinking bot', () => {
  it('takes a kill when one is on offer', () => {
    let g = base();
    const b = 6;
    g = on(g, 's1-c0', b);
    g = on(g, 's1-c1', 12);
    const victimCell = R1[b + 3];
    if (isSafeCell(victimCell)) throw new Error('pick another cell');
    g = on(g, 's0-c0', R0.indexOf(victimCell));
    expect(chooseBotMove(g, 1, 3)?.capturedCoinId).toBe('s0-c0');
  });

  it('prefers an X cell to a cell an opponent is likely to reach', () => {
    // Find a layout: coin A can step onto an X cell, coin B onto a normal cell three steps ahead of an enemy coin.
    let found: GameState | null = null;
    outer: for (let a = 0; a < 30 && !found; a++) {
      if (!isSafeCell(R1[a + 3])) continue;
      for (let b = 0; b < 30; b++) {
        if (b === a || isSafeCell(R1[b + 3]) || isSafeCell(R1[b])) continue;
        const cell = R1[b + 3];
        const e = R0.indexOf(cell) - 3; // an enemy coin three cells behind that cell
        if (e < 0 || isSafeCell(R0[e])) continue;
        let g = base();
        g = on(g, 's1-c0', a);
        g = on(g, 's1-c1', b);
        g = on(g, 's0-c0', e);
        found = g;
        break outer;
      }
    }
    expect(found).not.toBeNull();
    expect(chooseBotMove(found!, 1, 3)?.coinId).toBe('s1-c0');
  });

  it('runs a threatened coin to safety', () => {
    let found: GameState | null = null;
    for (let b = 0; b < 30 && !found; b++) {
      if (isSafeCell(R1[b]) || !isSafeCell(R1[b + 3])) continue;
      const e = R0.indexOf(R1[b]) - 3; // an enemy coin three behind my coin
      if (e < 0 || isSafeCell(R0[e])) continue;
      for (let a = 0; a < 30; a++) {
        if (a === b || isSafeCell(R1[a + 3]) || isSafeCell(R1[a]) || R1[a + 3] === R1[b]) continue;
        let g = base();
        g = on(g, 's1-c0', b);
        g = on(g, 's1-c1', a);
        g = on(g, 's0-c0', e);
        found = g;
        break;
      }
    }
    expect(found).not.toBeNull();
    expect(chooseBotMove(found!, 1, 3)?.coinId).toBe('s1-c0');
  });
});
