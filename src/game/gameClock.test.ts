import { formatClock, gameElapsedMs, gameSeconds } from './gameClock';

describe('The game clock', () => {
  it('counts from the start of the game while it is being played', () => {
    expect(gameElapsedMs({ startedAt: 1_000, finishedAt: null }, 66_000)).toBe(65_000);
  });

  it('stops when the game is over', () => {
    const finishedAt = new Date(31_000).toISOString();
    expect(gameElapsedMs({ startedAt: 1_000, finishedAt }, 9_999_999)).toBe(30_000);
    expect(gameSeconds({ startedAt: 1_000, finishedAt }, 9_999_999)).toBe(30);
  });

  it('is zero for an older game with no start time, and never negative', () => {
    expect(gameElapsedMs({ finishedAt: null }, 5_000)).toBe(0);
    expect(gameElapsedMs({ startedAt: 10_000, finishedAt: null }, 5_000)).toBe(0);
  });

  it('shows minutes and seconds only', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(65_000)).toBe('01:05');
    expect(formatClock(59_999)).toBe('00:59');
    expect(formatClock((75 * 60 + 3) * 1000)).toBe('75:03');
  });
});
