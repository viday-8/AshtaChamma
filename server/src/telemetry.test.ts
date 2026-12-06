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
