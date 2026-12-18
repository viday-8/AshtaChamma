import { RoomCore } from './roomCore';

function room3() {
  const room = RoomCore.create({ roomId: 'ABCDEF', totalSeats: 3, humanCount: 3, names: [], botLevel: 'mixed', teamMode: false }, 1000);
  const t = ['Ann', 'Bob', 'Cat'].map((n) => {
    const j = room.join(undefined, n, 1000);
    if (!j.ok) throw new Error('join');
    return j.token;
  });
  return { room, t };
}

describe('Online rooms: a player disconnects', () => {
  it('marks the seat disconnected, and the game plays on while two or more remain', () => {
    const { room, t } = room3();
    expect(room.offlineSeats([t[0], t[1], t[2]])).toEqual([]);
    expect(room.offlineSeats([t[0], t[1]])).toEqual([2]);
    expect(room.stalled([t[0], t[1]])).toBe(false);
    // Seat 0 is up and present: no auto play. If seat 0 left, the game plays its turn.
    expect(room.needsBotStep([t[0], t[1]])).toBe(false);
    expect(room.needsBotStep([t[1], t[2]])).toBe(true);
    expect(room.botStep(2000, [t[1], t[2]])).toBe(true);
  });

  it('a player who is away neither throws nor moves: the turn passes and their coins stay', () => {
    const { room, t } = room3();
    const coinsBefore = JSON.stringify(room.state().coins);
    expect(room.state().currentSeat).toBe(0);
    expect(room.botStep(2000, [t[1], t[2]])).toBe(true);
    expect(room.state().currentSeat).toBe(1);
    expect(room.state().phase).toBe('AWAIT_THROW');
    expect(room.state().lastThrow).toBeFalsy();
    expect(JSON.stringify(room.state().coins)).toBe(coinsBefore);
    expect(room.state().autoSeats ?? []).toEqual([]);
  });

  it('clients cannot ask for a skipped turn', () => {
    const { room, t } = room3();
    const r = room.actionFor(t[0], room.state().version, { type: 'SKIP_TURN' } as never);
    expect(r.ok).toBe(false);
  });

  it('waits for an invited player when only one is left', () => {
    const { room, t } = room3();
    expect(room.stalled([t[0]])).toBe(true);
    expect(room.needsBotStep([t[1]])).toBe(false);
  });

  it('an invited player takes the place of one who left; a full room still refuses', () => {
    const { room, t } = room3();
    const full = room.join(undefined, 'Dan', 3000, [t[0], t[1], t[2]]);
    expect(full.ok).toBe(false);
    const j = room.join(undefined, 'Dan', 3000, [t[0], t[1]]);
    expect(j.ok && j.seat).toBe(2);
    expect(room.state().config.seats[2].name).toBe('Dan');
    if (j.ok) expect(room.offlineSeats([t[0], t[1], j.token])).toEqual([]);
  });
});
