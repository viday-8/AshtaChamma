import { buildSeedLayout, launchFromHome } from './throwLayout';
import { CENTRE, CELL, GRID, homeSlot, rotatePoint } from './boardGeometry';

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Throw layout on the board', () => {
  it('gives every seed its own size and tilt', () => {
    const seeds = buildSeedLayout(Array(7).fill(true), seeded(3));
    expect(new Set(seeds.map((s) => s.rx.toFixed(3))).size).toBe(7);
    expect(new Set(seeds.map((s) => s.tilt.toFixed(3))).size).toBe(7);
  });

  it('lands every seed on the board, not in a line', () => {
    const seeds = buildSeedLayout(Array(7).fill(false), seeded(11));
    const half = GRID / 2;
    for (const s of seeds) {
      expect(Math.abs(s.landX - CENTRE)).toBeLessThanOrEqual(half - CELL * 0.6 + 1e-9);
      expect(Math.abs(s.landY - CENTRE)).toBeLessThanOrEqual(half - CELL * 0.6 + 1e-9);
    }
    // Not collinear: the landing spots spread in both directions.
    const xs = seeds.map((s) => s.landX);
    const ys = seeds.map((s) => s.landY);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(CELL);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(CELL);
  });

  it('keeps the bright/dark faces it was given', () => {
    const faces = [true, false, true, false, true, false, false];
    expect(buildSeedLayout(faces, seeded(5)).map((s) => s.bright)).toEqual(faces);
  });

  it('lands the cream face up for a bright seed, and the brown face up for a dark seed', () => {
    const seeds = buildSeedLayout([true, false, true, false, true, false, true], seeded(21));
    for (const s of seeds) {
      const upright = ((s.turn % 360) + 360) % 360;
      expect(upright).toBe(s.bright ? 0 : 180);
      expect(s.turn).toBeGreaterThanOrEqual(3 * 360);
    }
  });
});

describe('Throw launch', () => {
  it('starts each seed from its own slot in the thrower\'s home, turned to the board', () => {
    const seeds = buildSeedLayout([true, false, true, false, true, false, true], seeded(3));
    const launched = launchFromHome(seeds, 'left', 1);
    launched.forEach((s, i) => {
      const p = rotatePoint(homeSlot('left', i), 1);
      expect(s.startX).toBeCloseTo(p.x, 6);
      expect(s.startY).toBeCloseTo(p.y, 6);
      // The landing spot and the faces are unchanged: only the start moves.
      expect(s.landX).toBe(seeds[i].landX);
      expect(s.landY).toBe(seeds[i].landY);
      expect(s.bright).toBe(seeds[i].bright);
    });
  });
});
