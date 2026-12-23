import { describe, expect, it } from 'vitest';
import { lastSeenText } from './Friends';

describe('lastSeenText', () => {
  const now = 10_000_000_000;
  it('says when a friend was last in the game', () => {
    expect(lastSeenText(undefined, now)).toBe('Offline');
    expect(lastSeenText(now - 30_000, now)).toBe('Last seen just now');
    expect(lastSeenText(now - 5 * 60_000, now)).toBe('Last seen 5 min ago');
    expect(lastSeenText(now - 3 * 3_600_000, now)).toBe('Last seen 3 h ago');
    expect(lastSeenText(now - 30 * 3_600_000, now)).toBe('Last seen yesterday');
    expect(lastSeenText(now - 5 * 86_400_000, now)).toBe('Last seen 5 days ago');
  });
});
