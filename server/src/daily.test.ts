import { MemoryCoins, getBalance } from './coins';
import { MemoryStreaks, claimStreak, streakCoins, MemoryDaily, challengesOn, dayOf, dailyView, recordDaily } from './daily';

const NOON = Date.UTC(2026, 11, 27, 6, 0, 0);

describe('Daily challenges', () => {
  it('are three, of different kinds, and the same all day', () => {
    const list = challengesOn('2026-12-27');
    expect(list).toHaveLength(3);
    expect(new Set(list.map((c) => c.metric)).size).toBe(3);
    expect(challengesOn('2026-12-27')).toEqual(list);
  });
  it('change when the day changes at midnight India time', () => {
    expect(dayOf(Date.UTC(2026, 11, 27, 18, 29))).toBe('2026-12-27');
    expect(dayOf(Date.UTC(2026, 11, 27, 18, 31))).toBe('2026-12-28');
  });
  it('pay once when a goal is reached, never twice', () => {
    const daily = new MemoryDaily();
    const coins = new MemoryCoins();
    const base = getBalance(coins, 'p', NOON);
    const day = dayOf(NOON);
    const goals = challengesOn(day);
    const kill = goals.find((c) => c.metric === 'kills');
    for (let i = 0; i < 4; i += 1) recordDaily(daily, coins, { account: 'p', won: true, xp: 200, kills: 20 }, NOON + i);
    const earned = getBalance(coins, 'p', NOON + 10) - base;
    const expected = goals.reduce((n, c) => n + c.coins, 0);
    expect(earned).toBe(expected);
    expect(kill).toBeTruthy();
    expect(dailyView(daily, 'p', NOON).items.every((i) => i.done)).toBe(true);
  });
  it('shows progress that stops at the target', () => {
    const daily = new MemoryDaily();
    recordDaily(daily, new MemoryCoins(), { account: 'p', won: false, xp: 5, kills: 1 }, NOON);
    const view = dailyView(daily, 'p', NOON);
    expect(view.items.every((i) => i.progress <= i.target)).toBe(true);
    expect(view.resetsAt).toBeGreaterThan(NOON);
  });
});

describe('Login streak', () => {
  const DAY = 86_400_000;
  it('grows each day in a row, pays more each day (up to 7), and counts a day once', () => {
    const streaks = new MemoryStreaks();
    const coins = new MemoryCoins();
    const base = getBalance(coins, 'p', NOON);
    expect(claimStreak(streaks, coins, 'p', NOON)).toEqual({ streak: 1, claimedNow: true, coins: 20 });
    expect(claimStreak(streaks, coins, 'p', NOON + 1000)).toEqual({ streak: 1, claimedNow: false, coins: 0 });
    expect(claimStreak(streaks, coins, 'p', NOON + DAY)).toEqual({ streak: 2, claimedNow: true, coins: 40 });
    expect(getBalance(coins, 'p', NOON + DAY)).toBe(base + 60);
  });
  it('starts again after a missed day', () => {
    const streaks = new MemoryStreaks();
    const coins = new MemoryCoins();
    claimStreak(streaks, coins, 'p', NOON);
    claimStreak(streaks, coins, 'p', NOON + DAY);
    expect(claimStreak(streaks, coins, 'p', NOON + 3 * DAY).streak).toBe(1);
  });
  it('stops growing the pay after 7 days', () => {
    expect(streakCoins(7)).toBe(140);
    expect(streakCoins(30)).toBe(140);
  });
});
