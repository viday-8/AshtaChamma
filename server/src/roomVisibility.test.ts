import { RoomCore } from './roomCore';

function room(visibility?: 'public' | 'private', passcode?: string, players = 3) {
  return RoomCore.create({
    roomId: 'VIS001',
    totalSeats: 2,
    humanCount: 2,
    names: [],
    botLevel: 'mixed',
    teamMode: false,
    lobby: { players, teamSize: 1, teamMode: false },
    ...(visibility ? { visibility } : {}),
    ...(passcode ? { passcode } : {}),
  });
}

describe('Public and private rooms', () => {
  it('a private room needs its passcode, a public room does not', () => {
    const priv = room('private', 'ABC234');
    expect(priv.visibility()).toBe('private');
    expect(priv.passcodeOk(undefined)).toBe(false);
    expect(priv.passcodeOk('WRONG2')).toBe(false);
    expect(priv.passcodeOk('abc234')).toBe(true);
    expect(priv.passcode()).toBe('ABC234');
    const pub = room('public');
    expect(pub.passcodeOk(undefined)).toBe(true);
    expect(pub.passcode()).toBeNull();
  });

  it('a room made without a choice is private', () => {
    expect(room(undefined, 'ABC234').visibility()).toBe('private');
  });

  it('the listing shows the room but never the passcode', () => {
    const priv = room('private', 'ABC234');
    priv.join(undefined, 'Asha');
    const listing = priv.listing();
    expect(listing).toMatchObject({ code: 'VIS001', visibility: 'private', started: false, players: 1, seats: 3, mode: 'standard', host: 'Asha' });
    expect(JSON.stringify(listing)).not.toContain('ABC234');
  });

  it('a room whose game has begun is listed as started', () => {
    const r = room('public', undefined, 2);
    const a = r.join(undefined, 'A');
    r.join(undefined, 'B');
    if (!a.ok) throw new Error('join');
    r.startGame(a.token);
    expect(r.listing().started).toBe(true);
  });
});
