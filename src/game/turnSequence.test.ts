import { usedThrows } from './turnSequence';

describe('Which throws of a turn are used', () => {
  it('using the first throw marks only the first one', () => {
    expect(usedThrows([5, 14, 4], [14, 4])).toEqual([true, false, false]);
  });

  it('using a middle throw (14) marks only that one, not the first (5)', () => {
    expect(usedThrows([5, 14, 4], [5, 4])).toEqual([false, true, false]);
  });

  it('with nothing used, nothing is marked', () => {
    expect(usedThrows([5, 14, 4], [5, 14, 4])).toEqual([false, false, false]);
  });

  it('a repeated value is matched one for one', () => {
    expect(usedThrows([4, 4], [4])).toEqual([false, true]);
  });
});
