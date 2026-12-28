import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyAction, createGame } from './gameEngine';
import { makeConfig } from './fixtures';
import { cleanTimerMinutes, isTimed, pointsOf, rankByPoints, seatTimeMs, timeLimitMs } from './points';

describe('timer choice', () => {
  it('has no timer unless one of 20 minutes or more is given', () => {
    expect(cleanTimerMinutes(undefined)).toBeNull();
    expect(cleanTimerMinutes(null)).toBeNull();
    expect(cleanTimerMinutes(19)).toBeNull();
    expect(cleanTimerMinutes('abc')).toBeNull();
    expect(cleanTimerMinutes(20)).toBe(20);
    expect(cleanTimerMinutes('45')).toBe(45);
    expect(cleanTimerMinutes(30.9)).toBe(30);
    expect(cleanTimerMinutes(99999)).toBe(480);
  });
  it('turns minutes into milliseconds', () => {
    expect(timeLimitMs({ timerMinutes: 20 })).toBe(1_200_000);
    expect(timeLimitMs({})).toBeNull();
  });
});

describe('timed game', () => {
  afterEach(() => vi.useRealTimers());
  const timed = () => createGame({ ...makeConfig({ total: 2, humans: 2 }), timerMinutes: 20 });

  it('starts every seat at 0 points', () => {
    const g = timed();
    expect(isTimed(g)).toBe(true);
    expect(pointsOf(g, 0)).toBe(0);
    expect(pointsOf(g, 1)).toBe(0);
  });

  it('refuses TIME_UP early, and in a game with no timer', () => {
    expect(applyAction(timed(), { type: 'TIME_UP', seat: 0 }).ok).toBe(false);
    const plain = createGame(makeConfig({ total: 2, humans: 2 }));
    expect(applyAction(plain, { type: 'TIME_UP', seat: 0 }).ok).toBe(false);
  });

  it('ends the game when time is up, and the most points wins', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    let g = timed();
    g = { ...g, points: [10, 70] };
    vi.setSystemTime(new Date('2026-01-01T10:21:00Z'));
    const r = applyAction(g, { type: 'TIME_UP', seat: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.phase).toBe('GAME_OVER');
    expect(r.state.placings?.[0]).toBe(1);
  });

  it('a tie on points goes to the seat that plays first', () => {
    const g = { ...timed(), points: [30, 30] };
    expect(rankByPoints(g)).toEqual([0, 1]);
  });

  it('equal points: the player who used less time wins', () => {
    const g = { ...timed(), points: [30, 30], seatMs: [90_000, 40_000] };
    expect(rankByPoints(g)).toEqual([1, 0]);
  });

  it('only the player whose turn it is uses time, and it is charged at the move', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
    let g = timed();
    vi.setSystemTime(new Date('2026-01-01T10:00:30Z'));
    expect(seatTimeMs(g, 0, Date.now())).toBe(30_000);
    expect(seatTimeMs(g, 1, Date.now())).toBe(0);
    const r = applyAction(g, { type: 'PAUSE', seat: 0 });
    expect(r.ok).toBe(true);
    if (r.ok) g = r.state;
    vi.setSystemTime(new Date('2026-01-01T10:05:00Z'));
    expect(seatTimeMs(g, 0, Date.now())).toBe(30_000); // paused: stands still
    expect(g.seatMs?.[0]).toBe(30_000);
  });
});
