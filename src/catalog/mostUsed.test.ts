import { recordUse, resetUsage, topUsed } from './mostUsed';

describe('Most used reactions', () => {
  afterEach(() => resetUsage());
  it('puts the most used first, ties by list order, only ids still available, at most 5', () => {
    expect(topUsed({ a: 1, b: 5, c: 5, z: 9 }, ['a', 'b', 'c', 'd'])).toEqual(['b', 'c', 'a']);
    expect(topUsed({}, ['a', 'b'])).toEqual([]);
    expect(topUsed({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 }, ['a', 'b', 'c', 'd', 'e', 'f'])).toEqual(['f', 'e', 'd', 'c', 'b']);
  });
  it('counts uses and keeps them on the device', () => {
    recordUse('voice', 'x'); recordUse('voice', 'x'); recordUse('emoji', '🔥');
    expect(JSON.parse(localStorage.getItem('chintapikkala.rxuse')!)).toMatchObject({ voice: { x: 2 }, emoji: { '🔥': 1 } });
  });
});
