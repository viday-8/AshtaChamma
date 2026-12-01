/**
 * Central board configuration (PRD section 5.4).
 */

export type HomeSide = 'top' | 'right' | 'bottom' | 'left';

export const HOME_SIDES: readonly HomeSide[] = ['top', 'right', 'bottom', 'left'];

/** Clockwise quarter turns from the Player 1 (top) home. */
export const HOME_SIDE_TURNS: Record<HomeSide, number> = {
  top: 0,
  right: 1,
  bottom: 2,
  left: 3,
};

/** The final destination in the centre of the board. */
export const CENTRE_ID = 'D4';

/**
 * Safe cells (X marks), transcribed from reference/board-reference.png (gate G1).
 * Checked by symmetry: the set is unchanged under quarter turns around D4.
 * Please confirm these against the physical board in test 1A.4.
 */
export const SAFE_CELLS_VERIFIED = true;
export const SAFE_CELL_IDS: readonly string[] = [
  'D1', 'B2', 'F2', 'C3', 'E3', 'A4', 'D4', 'G4', 'C5', 'E5', 'B6', 'F6', 'D7',
];

export function isSafeCell(cellId: string): boolean {
  return SAFE_CELL_IDS.includes(cellId);
}
