import { countBeats } from './presence';

describe('Live player counts', () => {
  const now = 1_000_000;
  it('adds up the players in each mode, and ignores heartbeats that stopped', () => {
    const counts = countBeats(
      {
        a: { mode: 'local', players: 3, at: now },
        b: { mode: 'team-local', players: 6, at: now - 5_000 },
        c: { mode: 'online', players: 1, at: now - 61_000 }, // stopped: does not count
        d: { mode: 'team-online', players: 1, at: now - 1_000 },
        e: { mode: 'online', players: 1, at: now },
      },
      now,
    );
    expect(counts).toEqual({ total: 11, local: 3, teamLocal: 6, online: 1, teamOnline: 1 });
  });

  it('an empty room counts nothing', () => {
    expect(countBeats({}, now).total).toBe(0);
  });
});
