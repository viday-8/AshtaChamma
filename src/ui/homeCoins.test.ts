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
