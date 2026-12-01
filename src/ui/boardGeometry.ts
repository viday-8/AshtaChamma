import { HOME_SIDE_TURNS, type HomeSide } from '../game/boardConfig';
import { idToCell, normaliseTurns } from '../game/coords';

/**
 * SVG geometry for the board. Board drawing reads from here and never decides
 * game rules (PRD 5.2). All coordinates are in SVG user units.
 */
export const CELL = 56;
export const MARGIN = 62; // room for the four home tabs (they need about 58)
export const GRID = CELL * 7;
export const VIEW = GRID + MARGIN * 2;
export const CENTRE = VIEW / 2;
/** Home tab, drawn like the reference board: straight sides, then a round end. */
export const TAB_RADIUS = 34;
export const TAB_STRAIGHT = 24;
/** Seven seed slots for the top home, relative to the tab's base centre (two rows). */
const TOP_SLOTS: [number, number][] = [
  [-18, -10], [-6, -10], [6, -10], [18, -10],
  [-12, -28], [0, -28], [12, -28],
];

export interface Point {
  x: number;
  y: number;
}

/** Centre of a board cell, e.g. D4 is at the middle of the grid. */
export function cellCentre(cellId: string): Point {
  const { col, row } = idToCell(cellId);
  return { x: MARGIN + col * CELL + CELL / 2, y: MARGIN + row * CELL + CELL / 2 };
}

/** Clockwise rotation of a point around the board centre, in quarter turns. */
export function rotatePoint(p: Point, quarterTurns: number): Point {
  let dx = p.x - CENTRE;
  let dy = p.y - CENTRE;
  for (let i = 0; i < normaliseTurns(quarterTurns); i++) {
    const nx = -dy;
    const ny = dx;
    dx = nx;
    dy = ny;
  }
  return { x: CENTRE + dx, y: CENTRE + dy };
}

/** Position of a seed slot inside a home tab (index 0-6). */
export function homeSlot(side: HomeSide, index: number): Point {
  const [dx, dy] = TOP_SLOTS[Math.min(Math.max(index, 0), TOP_SLOTS.length - 1)];
  const top = { x: CENTRE + dx, y: MARGIN + dy };
  return rotatePoint(top, HOME_SIDE_TURNS[side]);
}

/** SVG path for one home tab, drawn for the top side. */
export function homePathTop(): string {
  const left = CENTRE - TAB_RADIUS;
  const right = CENTRE + TAB_RADIUS;
  const top = MARGIN - TAB_STRAIGHT;
  return `M ${left} ${MARGIN} L ${left} ${top} A ${TAB_RADIUS} ${TAB_RADIUS} 0 0 1 ${right} ${top} L ${right} ${MARGIN} Z`;
}

export function gridBounds() {
  return { x: MARGIN, y: MARGIN, size: GRID };
}
