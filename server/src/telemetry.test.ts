import { MemoryStore, summarize, validateEvent, validateReport, validateSuggestion } from './telemetry';
import type { StoredEvent } from '../../src/net/telemetryTypes';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);

function ev(partial: Partial<StoredEvent> & Pick<StoredEvent, 'type'>): StoredEvent {
  return { visitor: 'visitor-aaaa', session: 'session-aaaa', ts: NOW - HOUR, ...partial };
}

describe('Checking what the app sends', () => {
  it('accepts a good event and drops facts that are not on the list', () => {
    const e = validateEvent({ type: 'game_start', visitor: 'abcd-1234', session: 'efgh-5678', data: { mode: 'local', players: 2, playerName: 'Asha', chat: 'hi' } });
    expect(e?.data).toEqual({ mode: 'local', players: 2 });
  });

  it('refuses an unknown type, a missing id or an odd id', () => {
    expect(validateEvent({ type: 'hack', visitor: 'abcd-1234', session: 'efgh-5678' })).toBeNull();
    expect(validateEvent({ type: 'screen', visitor: 'x', session: 'efgh-5678' })).toBeNull();
    expect(validateEvent({ type: 'screen', visitor: 'abcd 1234', session: 'efgh-5678' })).toBeNull();
    expect(validateEvent(null)).toBeNull();
  });

  it('keeps only the last 30 steps of a report, clips long text and needs a described issue', () => {
    const steps = Array.from({ length: 45 }, (_, i) => ({ n: i + 1, at: i * 10, kind: 'action', text: 'x'.repeat(900) }));
    const r = validateReport({ issue: 'The coin did not move', steps, env: { version: '1', secret: 'no' } });
    expect(r?.steps).toHaveLength(30);
    expect(r?.steps[0].text).toHaveLength(400);
    expect(r?.env).toEqual({ version: '1' });
    expect(validateReport({ issue: 'ab', steps: [] })).toBeNull();
  });

  it('turns an unknown suggestion category into other', () => {
    expect(validateSuggestion({ text: 'Add a dark theme please', category: 'nonsense' })?.category).toBe('other');
    expect(validateSuggestion({ text: '', category: 'design' })).toBeNull();
  });
});

describe('Dashboard numbers', () => {
  it('count visitors, sessions, games, errors and group errors by message', () => {
    const store = new MemoryStore();
    store.addEvent(ev({ type: 'session_start', data: { device: 'phone', lang: 'te' } }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-bbbb', session: 'session-bbbb', data: { device: 'desktop', lang: 'en' } }));
    store.addEvent(ev({ type: 'game_start', data: { mode: 'local' } }));
    store.addEvent(ev({ type: 'game_start', data: { mode: 'online' } }));
    store.addEvent(ev({ type: 'game_over', data: { turns: 40 } }));
    store.addEvent(ev({ type: 'error', data: { message: 'Boom' } }));
    store.addEvent(ev({ type: 'error', data: { message: 'Boom' } }));
    store.addEvent(ev({ type: 'error', data: { message: 'Other' } }));
    const s = summarize(store, '24h', NOW);
    expect(s.totals).toMatchObject({ visitors: 2, sessions: 2, games: 2, gamesFinished: 1, errors: 3 });
    expect(s.byMode).toEqual({ local: 1, online: 1 });
    expect(s.byDevice).toEqual({ phone: 1, desktop: 1 });
    expect(s.topErrors[0]).toMatchObject({ message: 'Boom', count: 2 });
    expect(s.avgTurnsPerGame).toBe(40);
    expect(s.series.reduce((n, b) => n + b.games, 0)).toBe(2);
  });

  it('tell new visitors from returning ones, and ignore events outside the range', () => {
    const store = new MemoryStore();
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-new1' }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-old1', ts: NOW - 20 * DAY }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-old1', session: 'session-bbbb', ts: NOW - 2 * HOUR }));
    const s = summarize(store, '7d', NOW);
    expect(s.totals.visitors).toBe(2);
    expect(s.totals.newVisitors).toBe(1);
    expect(s.totals.returningVisitors).toBe(1);
    expect(s.totals.sessions).toBe(2);
  });

  it('put sessions into the right hour of the day for the viewer\'s time zone', () => {
    const store = new MemoryStore();
    store.addEvent(ev({ type: 'session_start', ts: Date.UTC(2026, 11, 6, 9, 30) }));
    expect(summarize(store, '24h', NOW, 0).hours[9]).toBe(1);
    // India is 5h30 ahead of UTC: the browser reports -330 minutes.
    expect(summarize(store, '24h', NOW, -330).hours[15]).toBe(1);
  });

  it('count reports and suggestions that nobody has looked at', () => {
    const store = new MemoryStore();
    const id = store.addReport({ issue: 'Something broke', steps: [], env: {} }, NOW);
    store.addSuggestion({ text: 'More themes please', category: 'design' }, NOW);
    expect(summarize(store, '24h', NOW).counts).toEqual({ reportsNew: 1, suggestionsNew: 1 });
    expect(store.setStatus('report', id, 'done')).toBe(true);
    expect(store.setStatus('report', 999, 'done')).toBe(false);
    expect(summarize(store, '24h', NOW).counts.reportsNew).toBe(0);
  });
});

describe('Guests and game time on the dashboard', () => {
  it('count a guest as a device that never signed in, and a signed-in device as no guest', () => {
    const store = new MemoryStore();
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-guest1', data: { signedIn: false } }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-guest2', session: 'session-bbbb', data: { signedIn: false } }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-user01', session: 'session-cccc', data: { signedIn: true } }));
    // A device that played as a guest first and signed in later is no longer a guest.
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-later1', session: 'session-dddd', ts: NOW - 5 * HOUR, data: { signedIn: false } }));
    store.addEvent(ev({ type: 'game_start', visitor: 'visitor-later1', session: 'session-dddd', data: { signedIn: true, mode: 'local' } }));
    const s = summarize(store, '24h', NOW);
    expect(s.guests).toEqual({ total: 2, inRange: 2 });
  });

  it('only count guests seen in the range as active, but all of them in the total', () => {
    const store = new MemoryStore();
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-old001', ts: NOW - 20 * DAY, data: { signedIn: false } }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-new001', session: 'session-bbbb', data: { signedIn: false } }));
    expect(summarize(store, '7d', NOW).guests).toEqual({ total: 2, inRange: 1 });
  });

  it('average the length of finished games', () => {
    const store = new MemoryStore();
    store.addEvent(ev({ type: 'game_over', data: { turns: 40, seconds: 600 } }));
    store.addEvent(ev({ type: 'game_over', data: { turns: 40, seconds: 900 } }));
    store.addEvent(ev({ type: 'game_over', data: { turns: 40 } })); // an older game with no time
    expect(summarize(store, '24h', NOW).avgSecondsPerGame).toBe(750);
  });

  it('keep the signed-in flag and the seconds an event carries, and the clock a report step carries', () => {
    const e = validateEvent({ type: 'game_over', visitor: 'abcd-1234', session: 'efgh-5678', data: { signedIn: true, seconds: 321, other: 'x' } });
    expect(e?.data).toEqual({ signedIn: true, seconds: 321 });
    const r = validateReport({ issue: 'It froze', steps: [{ n: 1, at: 0, kind: 'action', text: 'Pressed Throw', clock: '12:05' }, { n: 2, at: 5, kind: 'result', text: 'x', clock: 'nonsense' }], env: { gameTime: '12:05' } });
    expect(r?.steps[0].clock).toBe('12:05');
    expect(r?.steps[1].clock).toBeUndefined();
    expect(r?.env).toEqual({ gameTime: '12:05' });
  });
});

describe('Visits are counted once, and the window can be any day or span', () => {
  it('count a visit once even if its start was stored twice (an old refresh)', () => {
    const store = new MemoryStore();
    store.addEvent(ev({ type: 'session_start', data: { device: 'phone' } }));
    store.addEvent(ev({ type: 'session_start', data: { device: 'phone' } })); // same session again
    store.addEvent(ev({ type: 'session_start', data: { device: 'phone' } }));
    const s = summarize(store, '24h', NOW);
    expect(s.totals.sessions).toBe(1);
    expect(s.series.reduce((n, b) => n + b.sessions, 0)).toBe(1);
    expect(s.hours.reduce((n, h) => n + h, 0)).toBe(1);
    expect(s.byDevice).toEqual({ phone: 1 });
  });

  it('tell a session that was already counted, a device already seen, and keep running totals', () => {
    const store = new MemoryStore();
    store.addEvent(ev({ type: 'session_start' }));
    expect(store.hasSession('session-aaaa')).toBe(true);
    expect(store.hasSession('session-zzzz')).toBe(false);
    expect(store.hasVisitor('visitor-aaaa')).toBe(true);
    store.bump('visits');
    store.bump('visits');
    store.bump('people');
    expect([store.counter('visits'), store.counter('people')]).toEqual([2, 1]);
  });

  it('show exactly the span that was asked for: one day, hour by hour, with the visits on the right hours', () => {
    const store = new MemoryStore();
    const dayStart = Date.UTC(2026, 11, 3, 0, 0, 0);
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-day3a1', session: 'session-day3a1', ts: dayStart + 9 * HOUR + 5 * 60_000 }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-day3b1', session: 'session-day3b1', ts: dayStart + 9 * HOUR + 40 * 60_000 }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-day3c1', session: 'session-day3c1', ts: dayStart + 15 * HOUR }));
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-day4d1', session: 'session-day4d1', ts: dayStart + DAY + 2 * HOUR })); // the next day: outside
    const s = summarize(store, { from: dayStart, to: dayStart + DAY }, NOW, 0);
    expect(s.range).toBe('custom');
    expect(s.bucketMs).toBe(HOUR);
    expect(s.series).toHaveLength(24);
    expect(s.series[9].sessions).toBe(2);
    expect(s.series[15].sessions).toBe(1);
    expect(s.totals.sessions).toBe(3);
    expect(s.hours[9]).toBe(2);
  });

  it('show a longer span day by day, with days starting at the viewer\'s midnight', () => {
    const store = new MemoryStore();
    // India is 5h30 ahead of UTC (the browser reports -330). 20:00 UTC on 3 Dec is 01:30 on 4 Dec there.
    const ts = Date.UTC(2026, 11, 3, 20, 0, 0);
    store.addEvent(ev({ type: 'session_start', visitor: 'visitor-ist001', session: 'session-ist001', ts }));
    const fromLocalMidnight = Date.UTC(2026, 11, 3, 18, 30, 0); // 4 Dec 00:00 in India
    const s = summarize(store, { from: fromLocalMidnight - 3 * DAY, to: fromLocalMidnight + 2 * DAY }, NOW, -330);
    expect(s.bucketMs).toBe(DAY);
    expect(s.series).toHaveLength(5);
    const hit = s.series.findIndex((b) => b.sessions === 1);
    expect(hit).toBe(3); // the 4th day of the span is 4 Dec in India
    expect(s.series[hit].t).toBe(fromLocalMidnight);
  });
});
