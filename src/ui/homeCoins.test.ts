import { GRID, inGrid, stepToward, toViewBox } from './homeCoins';

describe('home coins', () => {
  it('maps the screen onto the 400 x 400 picture, which covers the screen', () => {
    expect(toViewBox(500, 400, 1000, 800)).toEqual({ x: 200, y: 200 });
    expect(toViewBox(0, 0, 1000, 800)).toEqual({ x: 0, y: 40 }); // scaled by width, so the top and bottom of the picture are cut off
  });
  it('knows what is inside the grid', () => {
    expect(inGrid({ x: GRID.min, y: GRID.max })).toBe(true);
    expect(inGrid({ x: 10, y: 200 })).toBe(false);
  });
  it('moves a coin towards the target and says when it has arrived', () => {
    const a = stepToward({ x: 0, y: 0 }, { x: 30, y: 40 }, 10);
    expect(a.arrived).toBe(false);
    expect(a.pos.x).toBeCloseTo(6);
    expect(a.pos.y).toBeCloseTo(8);
    expect(stepToward({ x: 0, y: 0 }, { x: 3, y: 4 }, 10)).toEqual({ pos: { x: 3, y: 4 }, arrived: true });
  });
});

import { fleeCell, nodeOf, nodePos, stepCell, wanderCell } from './homeCoins';
describe('coins stay on the grid lines', () => {
  it('maps a point to the nearest crossing and back', () => {
    expect(nodeOf({ x: 3, y: 500 })).toEqual({ gx: 0, gy: 7 });
    expect(nodePos({ gx: 2, gy: 1 })).toEqual({ x: 140, y: 100 });
  });
  it('walks one line at a time, never diagonally', () => {
    const from = { gx: 1, gy: 1 };
    const to = { gx: 4, gy: 3 };
    const a = stepCell(from, to, true);
    expect(a).toEqual({ gx: 2, gy: 1 });
    expect(stepCell(from, to, false)).toEqual({ gx: 1, gy: 2 });
    expect(stepCell(to, to, true)).toEqual(to);
  });
  it('scatters away from the pointer without leaving the grid', () => {
    for (let r = 0; r < 1; r += 0.2) {
      const n = fleeCell({ gx: 4, gy: 4 }, { gx: 3, gy: 3 }, r);
      expect(n.gx).toBeGreaterThanOrEqual(0);
      expect(n.gy).toBeGreaterThanOrEqual(0);
      expect(Math.abs(n.gx - 3) + Math.abs(n.gy - 3)).toBe(3); // from 2 away to 3 away
    }
    const corner = wanderCell({ gx: 7, gy: 7 }, { gx: 6, gy: 7 }, 0.9);
    expect(corner).toEqual({ gx: 7, gy: 6 });
  });
});
