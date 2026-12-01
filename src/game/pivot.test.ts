import { computeMove, legalMovesFor } from './movementEngine';
import { makeGame, placeCoin } from './fixtures';
import { PIVOT_ENTRY_INDEX, PLAYER_1_PATH, ROAMING_LAST_INDEX, routeForQuarterTurns } from './pathConfig';
import { cellToId, idToCell, rotateCell } from './coords';

describe('Roaming area and pivot area', () => {
  it('the roaming area is the outer ring: D1 round to E1 (24 cells)', () => {
    expect(PLAYER_1_PATH[0]).toBe('D1');
    expect(PLAYER_1_PATH[ROAMING_LAST_INDEX]).toBe('E1');
    expect(ROAMING_LAST_INDEX + 1).toBe(PIVOT_ENTRY_INDEX);
    const outer = PLAYER_1_PATH.slice(0, PIVOT_ENTRY_INDEX);
    for (const id of outer) {
      const { col, row } = idToCell(id);
      expect(col === 0 || col === 6 || row === 0 || row === 6).toBe(true);
    }
  });

  it('each player enters the pivot at the rotated F2: F2, F6, B6, B2', () => {
    const entries = [0, 1, 2, 3].map((t) => cellToId(rotateCell(idToCell('F2'), t)));
    expect(entries).toEqual(['F2', 'F6', 'B6', 'B2']);
    for (let t = 0; t < 4; t++) {
      expect(routeForQuarterTurns(t)[PIVOT_ENTRY_INDEX]).toBe(entries[t]);
    }
  });

  it('without a capture, a coin cannot go past E1 into the pivot', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 21 });
    expect(computeMove(game, game.coins[0], 2)?.destinationId).toBe('E1');
    expect(computeMove(game, game.coins[0], 3)).toBeNull(); // would go into the pivot
  });

  it('after a capture, the coin can go into the pivot and on to the centre', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = { ...game, captures: [1, 0] };
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 21 });
    expect(computeMove(game, game.coins[0], 3)?.destinationId).toBe('F2');
  });

  it('a drawn coin cannot use a power number on a coin already running', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 5 });
    const sixes = legalMovesFor(game, 0, 6);
    expect(sixes).toHaveLength(1);
    expect(sixes[0].draws).toHaveLength(1);
    expect(sixes.some((m) => m.coinId === 's0-c0' && !m.draws)).toBe(false);
  });

  it('once every coin is out of home, power numbers move the coins on the board', () => {
    let game = makeGame({ total: 2, humans: 1 });
    for (let i = 0; i < 7; i++) game = placeCoin(game, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 3 + i });
    expect(legalMovesFor(game, 0, 6).some((m) => !m.draws)).toBe(true);
  });
});
