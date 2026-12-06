import { DAY_MS, dayText, parseDay, windowFor } from './dateRange';

// Noon on 6 December 2026, local time.
const NOW = new Date(2026, 11, 6, 12, 0, 0).getTime();
const MIDNIGHT = new Date(2026, 11, 6).getTime();
const none = { from: '', to: '' };

describe('Dashboard date windows', () => {
  it('today runs from midnight to now', () => {
    expect(windowFor('today', none, NOW)).toEqual({ from: MIDNIGHT, to: NOW });
  });

  it('yesterday is the whole of the day before', () => {
    expect(windowFor('yesterday', none, NOW)).toEqual({ from: MIDNIGHT - DAY_MS, to: MIDNIGHT });
  });

  it('the named ranges end now', () => {
    expect(windowFor('24h', none, NOW)).toEqual({ from: NOW - DAY_MS, to: NOW });
    expect(windowFor('7d', none, NOW)).toEqual({ from: NOW - 7 * DAY_MS, to: NOW });
    expect(windowFor('30d', none, NOW)).toEqual({ from: NOW - 30 * DAY_MS, to: NOW });
  });

  it('one chosen date is that whole day; leaving "to" empty does the same', () => {
    const day = { from: MIDNIGHT - 3 * DAY_MS, to: MIDNIGHT - 2 * DAY_MS };
    expect(windowFor('custom', { from: '2026-12-03', to: '' }, NOW)).toEqual(day);
    expect(windowFor('custom', { from: '2026-12-03', to: '2026-12-03' }, NOW)).toEqual(day);
  });

  it('a span of dates covers both end days, and swapped dates are put right', () => {
    const span = { from: MIDNIGHT - 5 * DAY_MS, to: MIDNIGHT - DAY_MS };
    expect(windowFor('custom', { from: '2026-12-01', to: '2026-12-04' }, NOW)).toEqual(span);
    expect(windowFor('custom', { from: '2026-12-04', to: '2026-12-01' }, NOW)).toEqual(span);
  });

  it('never reaches into the future, and needs a real date', () => {
    expect(windowFor('custom', { from: '2026-12-05', to: '2026-12-31' }, NOW)?.to).toBe(NOW);
    expect(windowFor('custom', { from: '', to: '' }, NOW)).toBeNull();
    expect(windowFor('custom', { from: 'soon', to: '' }, NOW)).toBeNull();
  });

  it('turns dates into text and back', () => {
    expect(dayText(parseDay('2026-12-06')!)).toBe('2026-12-06');
  });
});
