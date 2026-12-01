import { allCellIds, cellToId, idToCell, isInBoard, isValidCellId, rotateCell } from './coords';
import { HOME_SIDE_TURNS, isSafeCell, SAFE_CELL_IDS, SAFE_CELLS_VERIFIED } from './boardConfig';
import {
  LAST_TRACK_INDEX,
  PLAYER_1_PATH,
  PLAYER_1_END,
  PLAYER_1_START,
  ROUTE_LENGTH,
  routeForQuarterTurns,
  validateRoute,
} from './pathConfig';

describe('Coordinates', () => {
  it('converts IDs to grid cells and back', () => {
    expect(idToCell('A1')).toEqual({ col: 0, row: 0 });
    expect(idToCell('D4')).toEqual({ col: 3, row: 3 });
    expect(idToCell('G7')).toEqual({ col: 6, row: 6 });
    for (const id of allCellIds()) {
      expect(cellToId(idToCell(id))).toBe(id);
    }
  });

  it('has exactly 49 valid cells', () => {
    const ids = allCellIds();
    expect(ids).toHaveLength(49);
    expect(new Set(ids).size).toBe(49);
    expect(ids.every(isValidCellId)).toBe(true);
  });

  it('rejects invalid IDs and off-board cells', () => {
    expect(isValidCellId('H1')).toBe(false);
    expect(isValidCellId('A8')).toBe(false);
    expect(isValidCellId('a1')).toBe(false);
    expect(isInBoard({ col: 7, row: 0 })).toBe(false);
    expect(() => idToCell('Z9')).toThrow();
  });

  it('rotates clockwise around D4: top home to right home', () => {
    expect(cellToId(rotateCell(idToCell('D1'), 1))).toBe('G4');
    expect(cellToId(rotateCell(idToCell('D1'), 2))).toBe('D7');
    expect(cellToId(rotateCell(idToCell('D1'), 3))).toBe('A4');
    expect(cellToId(rotateCell(idToCell('D4'), 1))).toBe('D4');
  });
});

describe('Board configuration', () => {
  it('has the 13 safe cells transcribed from the reference image (gate G1)', () => {
    expect(SAFE_CELLS_VERIFIED).toBe(true);
    expect([...SAFE_CELL_IDS].sort()).toEqual(
      ['A4', 'B2', 'B6', 'C3', 'C5', 'D1', 'D4', 'D7', 'E3', 'E5', 'F2', 'F6', 'G4'],
    );
    expect(isSafeCell('D1')).toBe(true);
    expect(isSafeCell('A1')).toBe(false);
  });

  it('the safe-cell set is symmetric under quarter turns around D4', () => {
    for (const id of SAFE_CELL_IDS) {
      for (let t = 1; t < 4; t++) {
        expect(SAFE_CELL_IDS).toContain(cellToId(rotateCell(idToCell(id), t)));
      }
    }
  });

  it('maps the four homes to top, right, bottom and left', () => {
    expect(HOME_SIDE_TURNS).toEqual({ top: 0, right: 1, bottom: 2, left: 3 });
  });
});

describe('Player 1 route (PRD 6.6)', () => {
  it('matches the exact confirmed sequence length and ends', () => {
    expect(ROUTE_LENGTH).toBe(47);
    expect(PLAYER_1_START).toBe('D1');
    expect(PLAYER_1_END).toBe('C3');
  });

  it('has no duplicates, uses only board cells, and never enters D3 or D4', () => {
    expect(validateRoute(PLAYER_1_PATH, { start: 'D1', end: 'C3' })).toEqual([]);
    expect(PLAYER_1_PATH).not.toContain('D3');
    expect(PLAYER_1_PATH).not.toContain('D4');
  });

  it('visits every board cell except D3 and D4', () => {
    const expected = allCellIds().filter((id) => id !== 'D3' && id !== 'D4').sort();
    expect([...PLAYER_1_PATH].sort()).toEqual(expected);
  });

  it('keeps C3 diagonal to the centre so the special finish is a single step', () => {
    const c3 = idToCell('C3');
    const d4 = idToCell('D4');
    expect(Math.abs(c3.col - d4.col)).toBe(1);
    expect(Math.abs(c3.row - d4.row)).toBe(1);
  });

  it('the last track cell is C3 (index 46)', () => {
    expect(LAST_TRACK_INDEX).toBe(46);
  });
});

describe('Other players\' routes (gate G4, validated by rotation)', () => {
  const sides = [0, 1, 2, 3];
  for (const turns of sides) {
    it(`route for ${turns} quarter turn(s) is valid, starts and ends correctly`, () => {
      const route = routeForQuarterTurns(turns);
      const expectedStart = cellToId(rotateCell(idToCell('D1'), turns));
      const expectedEnd = cellToId(rotateCell(idToCell('C3'), turns));
      expect(validateRoute(route, { start: expectedStart, end: expectedEnd })).toEqual([]);
    });
  }

  it('starts each route on its own side of the board', () => {
    expect(routeForQuarterTurns(0)[0]).toBe('D1'); // top
    expect(routeForQuarterTurns(1)[0]).toBe('G4'); // right
    expect(routeForQuarterTurns(2)[0]).toBe('D7'); // bottom
    expect(routeForQuarterTurns(3)[0]).toBe('A4'); // left
  });

  it('reports invalid routes instead of hiding them', () => {
    const broken = [...PLAYER_1_PATH];
    broken[5] = broken[6];
    expect(validateRoute(broken).some((p) => p.includes('Duplicate'))).toBe(true);
    expect(validateRoute(['Z9']).length).toBeGreaterThan(0);
  });
});
