import { activeBroadcast, broadcastEnd, cleanBroadcast } from './broadcast';

describe('Admin broadcast', () => {
  it('tidies the text and keeps it short', () => {
    expect(cleanBroadcast('  Double   XP\n tonight!  ')).toBe('Double XP tonight!');
    expect(cleanBroadcast('x'.repeat(500))).toHaveLength(140);
    expect(cleanBroadcast(42)).toBe('');
  });
  it('shows only until it runs out, with a new id for every message', () => {
    const row = { text: 'Hello', until: 5000, at: 1000 };
    expect(activeBroadcast(row, 2000)).toEqual({ id: '1000', text: 'Hello', until: 5000 });
    expect(activeBroadcast(row, 5000)).toBeNull();
    expect(activeBroadcast(null, 0)).toBeNull();
    expect(activeBroadcast({ ...row, text: '' }, 2000)).toBeNull();
  });
  it('is set for some hours, at most 72', () => {
    expect(broadcastEnd(1, 0)).toBe(3_600_000);
    expect(broadcastEnd(500, 0)).toBe(72 * 3_600_000);
    expect(broadcastEnd(0, 9)).toBe(0);
  });
});
