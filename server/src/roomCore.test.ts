import { RoomCore } from './roomCore';

const humanTwoBotTwo = {
  roomId: 'ABC123',
  totalSeats: 4 as const,
  humanCount: 2,
  names: [],
  botLevel: 'normal' as const,
  teamMode: false,
};

describe('Room seats and joining', () => {
  it('assigns human seats in order and gives each player a token', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    const a = room.join(undefined);
    const b = room.join(undefined);
    expect(a.ok && a.seat).toBe(0);
    expect(b.ok && b.seat).toBe(1);
    expect(a.ok && a.token).not.toEqual(b.ok && b.token);
  });

  it('refuses a third player when every human seat is taken', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    room.join(undefined);
    room.join(undefined);
    const third = room.join(undefined);
    expect(third.ok).toBe(false);
  });

  it('reconnects a returning player to the same seat with their token', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    const first = room.join(undefined);
    if (!first.ok) throw new Error('join failed');
    const again = room.join(first.token);
    expect(again.ok && again.seat).toBe(0);
    expect(again.ok && again.token).toBe(first.token);
  });

  it('waits until every human has joined before the game starts', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    const first = room.join(undefined);
    if (!first.ok) throw new Error('join failed');
    expect(room.waitingFor()).toEqual([1]);
    const result = room.actionFor(first.token, room.state().version, { type: 'THROW', source: { kind: 'test', value: 5 } });
    expect(result.ok).toBe(false);
    expect(room.needsBotStep()).toBe(false);
  });
});

describe('Server-side authority', () => {
  afterEach(() => vi.restoreAllMocks());
  it('rejects actions without a token', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    room.join(undefined);
    room.join(undefined);
    const result = room.actionFor(undefined, 0, { type: 'THROW', source: { kind: 'test', value: 5 } });
    expect(result.ok).toBe(false);
  });

  it('a player cannot act for another seat (the seat comes from the token)', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    const p1 = room.join(undefined);
    const p2 = room.join(undefined);
    if (!p1.ok || !p2.ok) throw new Error('join failed');
    // Seat 0 is the one whose turn it is. Seat 1 tries to throw.
    const result = room.actionFor(p2.token, room.state().version, { type: 'THROW', source: { kind: 'test', value: 5 } });
    expect(result.ok).toBe(false);
  });

  it('rejects a stale or duplicate action by version', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    const p1 = room.join(undefined);
    room.join(undefined);
    if (!p1.ok) throw new Error('join failed');
    const version = room.state().version;
    expect(room.actionFor(p1.token, version, { type: 'THROW', source: { kind: 'test', value: 5 } }).ok).toBe(true);
    // Sending the same request again, with the old version, must fail.
    const dup = room.actionFor(p1.token, version, { type: 'THROW', source: { kind: 'test', value: 5 } });
    expect(dup.ok).toBe(false);
  });

  it('applies the queued throws in order through the shared engine', () => {
    // First throw: seven cream faces = 7 (power, throw again). Second: two cream = 2 (normal).
    const rand = vi.spyOn(Math, 'random');
    const sevenCream = Array(7).fill(0.1);
    const twoCream = [0.1, 0.1, 0.9, 0.9, 0.9, 0.9, 0.9];
    rand.mockReturnValueOnce(sevenCream[0]);
    for (let i = 1; i < 7; i++) rand.mockReturnValueOnce(0.1);
    for (const v of twoCream) rand.mockReturnValueOnce(v);
    rand.mockReturnValue(0.9);
    const room = RoomCore.create(humanTwoBotTwo);
    const p1 = room.join(undefined);
    room.join(undefined);
    if (!p1.ok) throw new Error('join failed');
    const first = room.actionFor(p1.token, room.state().version, { type: 'THROW', source: { kind: 'seeds', faces: [] } });
    expect(first.ok).toBe(true);
    expect(room.state().pending).toEqual([7]);
    expect(room.state().currentSeat).toBe(0);
    const second = room.actionFor(p1.token, room.state().version, { type: 'THROW', source: { kind: 'seeds', faces: [] } });
    expect(second.ok).toBe(true);
    // The 7 drew a coin out, then the 2 moved it: the turn has passed to the bots.
    expect(room.state().coins.some((c) => c.seat === 0 && c.state === 'ON_BOARD')).toBe(true);
    expect(room.state().currentSeat).toBe(1);
  });
});

describe('Throws come from the server', () => {
  it('ignores client-supplied seed faces and never accepts test-only actions online', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    const p1 = room.join(undefined);
    room.join(undefined);
    if (!p1.ok) throw new Error('join failed');
    const claimed = ['bright', 'dark', 'dark', 'dark', 'dark', 'dark', 'dark'] as const;
    const result = room.actionFor(p1.token, room.state().version, {
      type: 'THROW',
      source: { kind: 'seeds', faces: [...claimed] },
    });
    expect(result.ok).toBe(true);
    const last = room.state().lastThrow!;
    expect(last.source).toBe('seeds');
    expect(last.faces).toHaveLength(7);
    expect(room.actionFor(p1.token, room.state().version, { type: 'TEST_FINISH_COIN', coinId: 's0-c0' }).ok).toBe(false);
  });
});

describe('Bots on the server', () => {
  afterEach(() => vi.restoreAllMocks());

  it('bots play after the human seats, using the shared engine', () => {
    // The human's seeds: two cream faces (a 2, normal, with no legal move), then the rest dark.
    const rand = vi.spyOn(Math, 'random');
    rand.mockReturnValueOnce(0.1).mockReturnValueOnce(0.1).mockReturnValue(0.9);
    const room = RoomCore.create({ ...humanTwoBotTwo, humanCount: 1 });
    const p1 = room.join(undefined);
    if (!p1.ok) throw new Error('join failed');
    room.actionFor(p1.token, room.state().version, { type: 'THROW', source: { kind: 'seeds', faces: [] } });
    // A 2 has no legal move, so the turn passes to the bots, which are due to play.
    expect(room.state().currentSeat).toBe(1);
    expect(room.needsBotStep()).toBe(true);
    expect(room.botStep()).toBe(true);
    expect(room.state().log.some((l) => /Bot 2 threw/.test(l.text))).toBe(true);
  });

  it('bots never play while a human seat is still empty', () => {
    const room = RoomCore.create({ ...humanTwoBotTwo, humanCount: 1, totalSeats: 2 });
    expect(room.waitingFor()).toEqual([0]);
    expect(room.botStep()).toBe(false);
  });
});

describe('Persistence round trip', () => {
  afterEach(() => vi.restoreAllMocks());
  it('a room can be rebuilt from its stored data', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.4); // a random throw of 5
    const room = RoomCore.create(humanTwoBotTwo);
    const p1 = room.join(undefined);
    room.join(undefined);
    if (!p1.ok) throw new Error('join failed');
    room.actionFor(p1.token, room.state().version, { type: 'THROW', source: { kind: 'test', value: 5 } });
    const copy = RoomCore.fromData(JSON.parse(JSON.stringify(room.snapshot())));
    expect(copy.state().pending).toEqual([7]); // seven cream faces (the mocked roll): a power throw
    expect(copy.join(p1.token).ok && copy.join(p1.token)).toBeTruthy();
  });
});

describe('Player names when joining', () => {
  const twoPlayers = { roomId: 'NAME01', totalSeats: 2 as const, humanCount: 2, names: [], botLevel: 'mixed' as const, teamMode: false };

  it('the name typed on joining becomes that seat\'s name, in the game state too', () => {
    const room = RoomCore.create(twoPlayers);
    const host = room.join(undefined, 'Asha');
    const guest = room.join(undefined, '  Ravi   K ');
    expect(host.ok && guest.ok).toBe(true);
    const seats = room.state().config.seats;
    expect(seats[0].name).toBe('Asha');
    expect(seats[1].name).toBe('Ravi K');
    // The room's own config is updated too, so a stored room keeps the names.
    expect(room.snapshot().config.seats[1].name).toBe('Ravi K');
  });

  it('refuses a name another player in the room already uses (any letter case)', () => {
    const room = RoomCore.create(twoPlayers);
    expect(room.join(undefined, 'Asha').ok).toBe(true);
    const again = room.join(undefined, 'asha');
    expect(again.ok).toBe(false);
    expect(room.waitingFor()).toEqual([1]);
  });

  it('a returning player keeps their seat and name with their token', () => {
    const room = RoomCore.create(twoPlayers);
    const host = room.join(undefined, 'Asha');
    if (!host.ok) throw new Error('join failed');
    const back = room.join(host.token, 'Someone else');
    expect(back.ok && back.seat).toBe(0);
    expect(room.state().config.seats[0].name).toBe('Asha');
  });
});

describe('Chat sender', () => {
  it('gives the seat and name behind a joined player, and nothing for an unknown token', () => {
    const room = RoomCore.create({ roomId: 'CHAT01', totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false });
    const host = room.join(undefined, 'Asha');
    if (!host.ok) throw new Error('join failed');
    expect(room.senderFor(host.token)).toEqual({ seat: 0, name: 'Asha' });
    expect(room.senderFor('nobody')).toBeNull();
    expect(room.senderFor(undefined)).toBeNull();
  });
});

describe('Signed-in players in a room', () => {
  const idA = 'u_' + 'a'.repeat(24);
  it('shows the username in each seat, and counts a finished game once with the winner', () => {
    const room = RoomCore.create(humanTwoBotTwo);
    const a = room.join(undefined);
    const b = room.join(undefined);
    if (!a.ok || !b.ok) throw new Error('join failed');
    room.bindAccount(a.token, { id: idA, username: 'anna' });
    expect(room.hasAccount(a.token)).toBe(true);
    expect(room.hasAccount(b.token)).toBe(false); // a guest
    expect(room.seatUsers()).toEqual({ 0: 'anna' });
    expect(room.statsToRecord()).toBeNull(); // not over yet
    const data = room.snapshot();
    data.game = { ...data.game, phase: 'GAME_OVER', winner: 0, placings: [0] };
    const over = RoomCore.fromData(data);
    expect(over.statsToRecord()).toMatchObject([{ account: idA, won: true }]);
    expect(over.statsToRecord()).toBeNull();
  });
});
