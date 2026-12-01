/**
 * Board coordinates. Columns A-G map to 0-6, rows 1-7 map to 0-6.
 * The canonical ID is column letter followed by row number (e.g. "D1").
 */
export const BOARD_SIZE = 7;
export const CENTRE_COL = 3; // column D
export const CENTRE_ROW = 3; // row 4
export const COLUMN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;

export interface Cell {
  col: number; // 0-based
  row: number; // 0-based
}

const CELL_ID_PATTERN = /^[A-G][1-7]$/;

export function isValidCellId(id: string): boolean {
  return CELL_ID_PATTERN.test(id);
}

export function isInBoard(cell: Cell): boolean {
  return (
    Number.isInteger(cell.col) &&
    Number.isInteger(cell.row) &&
    cell.col >= 0 &&
    cell.col < BOARD_SIZE &&
    cell.row >= 0 &&
    cell.row < BOARD_SIZE
  );
}

export function cellToId(cell: Cell): string {
  if (!isInBoard(cell)) {
    throw new Error(`Cell is outside the board: col=${cell.col}, row=${cell.row}`);
  }
  return `${COLUMN_LETTERS[cell.col]}${cell.row + 1}`;
}

export function idToCell(id: string): Cell {
  if (!isValidCellId(id)) {
    throw new Error(`Invalid cell id: ${id}`);
  }
  return {
    col: COLUMN_LETTERS.indexOf(id[0] as (typeof COLUMN_LETTERS)[number]),
    row: Number(id[1]) - 1,
  };
}

/** Every cell ID on the board, row by row (A1, B1, ... G1, A2, ...). */
export function allCellIds(): string[] {
  const ids: string[] = [];
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      ids.push(cellToId({ col, row }));
    }
  }
  return ids;
}

export function normaliseTurns(quarterTurns: number): number {
  return ((Math.round(quarterTurns) % 4) + 4) % 4;
}

/**
 * Rotate a cell clockwise around the centre D4 by a number of quarter turns.
 * 1 turn maps the top home onto the right home, and so on.
 */
export function rotateCell(cell: Cell, quarterTurns: number): Cell {
  let dx = cell.col - CENTRE_COL;
  let dy = cell.row - CENTRE_ROW;
  const turns = normaliseTurns(quarterTurns);
  for (let i = 0; i < turns; i++) {
    // Screen coordinates (y grows downwards): clockwise quarter turn.
    const nx = -dy;
    const ny = dx;
    dx = nx;
    dy = ny;
  }
  return { col: dx + CENTRE_COL, row: dy + CENTRE_ROW };
}
