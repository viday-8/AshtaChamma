import { commentate, openingLines, type PulseData } from './pulseCommentary';

const base = (patch: Partial<NonNullable<PulseData['pulse']>> = {}, at = 1000): PulseData => ({
  at,
  presence: null,
  pulse: { visitors: 3, signedIn: 1, guests: 2, inGame: { total: 0, online: 0, vsBots: 0, passAndPlay: 0 }, gamesStarted15m: 0, gamesFinished15m: 0, recent: [], ...patch },
  accounts: { registered: 10, joinedToday: 1, online: 1, lobby: 0, playing: 0 },
});

describe('admin live commentary', () => {
  it('opens with how things stand', () => {
    const lines = openingLines(base());
    expect(lines.map((l) => l.text).join(' ')).toContain('on the site now');
    expect(lines.some((l) => l.vars.n === 10)).toBe(true);
  });
  it('says when a guest arrives, a player signs in or someone leaves', () => {
    const a = base();
    expect(commentate(a, base({ visitors: 4, guests: 3 }, 2000))[0].text).toContain('guest');
    expect(commentate(a, base({ visitors: 4, signedIn: 2 }, 2000))[0].text).toContain('registered player came online');
    expect(commentate(a, base({ visitors: 2, guests: 1 }, 2000))[0].text).toContain('left');
    expect(commentate(a, base({}, 2000))).toEqual([]);
  });
  it('announces a game that started, once', () => {
    const a = base();
    const b = base({ recent: [{ ts: 1500, type: 'game_start', mode: 'online', players: 4, humans: 2 }], inGame: { total: 2, online: 2, vsBots: 0, passAndPlay: 0 } }, 2000);
    expect(commentate(a, b)[0].text).toContain('online game just started');
    expect(commentate(b, { ...b, at: 3000 })).toEqual([]);
  });
  it('announces a new registration', () => {
    const a = base();
    const b = { ...base({}, 2000), accounts: { registered: 11, joinedToday: 2, online: 1, lobby: 0, playing: 0 } };
    expect(commentate(a, b)[0].text).toContain('registered');
  });
});
