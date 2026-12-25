import { easedStepMs } from './stepEase';

describe('easedStepMs', () => {
  it('is slowest at both ends and quickest in the middle', () => {
    const times = Array.from({ length: 9 }, (_, i) => easedStepMs(70, 0, i, 9));
    expect(times[0]).toBeGreaterThan(times[4]);
    expect(times[8]).toBeGreaterThan(times[4]);
    expect(Math.min(...times)).toBe(times[4] <= times[5] ? times[4] : times[5]);
  });
  it('works for a walk backwards and for a single step', () => {
    expect(easedStepMs(45, 20, 20, -1)).toBeGreaterThan(easedStepMs(45, 20, 10, -1));
    expect(easedStepMs(70, 3, 3, 4)).toBe(70);
  });
});
