import type { HomeSide } from '../game/boardConfig';
import { CENTRE, CELL, GRID, homeSlot, rotatePoint } from './boardGeometry';

/**
 * Layout for one throw, shown on the board. Every seed has its own size, bean shape, start,
 * apex, landing spot and number of turns. The seed lands face-up on its real side: a bright
 * seed shows the cream face, a dark seed shows the brown face. Display only: the score is
 * decided by the faces (see seedEngine).
 */
export interface SeedLayout {
  bright: boolean;
  rx: number;
  ry: number;
  bend: number;
  /** Shape orientation in the board plane (degrees). */
  tilt: number;
  /** Total turn about the vertical axis (degrees). Ends on the face that is up. */
  turn: number;
  delayMs: number;
  startX: number;
  startY: number;
  apexX: number;
  apexY: number;
  landX: number;
  landY: number;
  /** Small bounce after landing. */
  bounceX: number;
  bounceY: number;
  /** Top-right tray where the seed rests after the throw. */
  trayX: number;
  trayY: number;
}

export const TRAY_SCALE = 0.55;
export const TRAY_SPOTS: readonly { x: number; y: number }[] = [
  { x: 446, y: 22 }, { x: 472, y: 22 }, { x: 498, y: 22 }, { x: 524, y: 22 },
  { x: 459, y: 50 }, { x: 485, y: 50 }, { x: 511, y: 50 },
];

/**
 * Starts each seed from its own seed slot in the thrower's home, so the toss leaves the player's
 * home and lands in the centre. The arc keeps its shape: same landing spot, same lift and sideways
 * curve. `quarterTurns` turns the home to where it is drawn on screen.
 */
export function launchFromHome(seeds: SeedLayout[], side: HomeSide, quarterTurns: number): SeedLayout[] {
  return seeds.map((s, i) => {
    const start = rotatePoint(homeSlot(side, i), quarterTurns);
    const midX = (s.startX + s.landX) / 2;
    const lift = Math.min(s.startY, s.landY) - s.apexY;
    return {
      ...s,
      startX: start.x,
      startY: start.y,
      apexX: (start.x + s.landX) / 2 + (s.apexX - midX),
      apexY: Math.max(12, Math.min(start.y, s.landY) - lift),
    };
  });
}

export function buildSeedLayout(faces: boolean[], rand: () => number = Math.random): SeedLayout[] {
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
  const span = GRID / 2 - CELL * 0.6;
  return faces.map((bright, i) => {
    const landX = CENTRE + between(-span, span);
    const landY = CENTRE + between(-span, span);
    const startX = CENTRE + between(-70, 70);
    const startY = CENTRE + 230;
    // Whole turns, then half a turn if the dark side must land up. Bright lands cream up.
    const turns = 3 + Math.floor(rand() * 3);
    return {
      bright,
      rx: between(9, 15),
      ry: between(15, 24),
      bend: between(-5, 5),
      tilt: between(-25, 25),
      turn: turns * 360 + (bright ? 0 : 180),
      delayMs: Math.round(between(0, 160)),
      startX,
      startY,
      apexX: (startX + landX) / 2 + between(-110, 110),
      apexY: Math.max(12, Math.min(startY, landY) - between(120, 190)),
      landX,
      landY,
      bounceX: between(-9, 9),
      bounceY: between(-12, -4),
      trayX: TRAY_SPOTS[i % TRAY_SPOTS.length].x,
      trayY: TRAY_SPOTS[i % TRAY_SPOTS.length].y,
    };
  });
}
