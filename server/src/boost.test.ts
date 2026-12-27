import { boostAt, boostEnd, boosted } from './boost';

describe('XP boost', () => {
  it('doubles while it is on and is 1 when it has ended', () => {
    expect(boostAt(5000, 1000).multiplier).toBe(2);
    expect(boostAt(5000, 5000).multiplier).toBe(1);
    expect(boostAt(0, 1000)).toEqual({ multiplier: 1, until: 0 });
  });
  it('is set for some hours, never more than 96, and 0 switches it off', () => {
    expect(boostEnd(24, 0)).toBe(86_400_000);
    expect(boostEnd(1000, 0)).toBe(96 * 3_600_000);
    expect(boostEnd(0, 5)).toBe(0);
    expect(boostEnd('x', 5)).toBe(0);
  });
  it('applies to XP', () => {
    expect(boosted(30, 2)).toBe(60);
    expect(boosted(30, 1)).toBe(30);
  });
});
