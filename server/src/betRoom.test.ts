import { RoomCore } from './roomCore';

function betRoom(players: number, stake = 100, guestRoom = false) {
  return RoomCore.create({
    roomId: 'BET001',
    totalSeats: 2,
    humanCount: 2,
    names: [],
    botLevel: 'mixed',
    teamMode: false,
    lobby: { players, teamSize: 1, teamMode: false },
    bet: { stake, guestRoom },
  });
}

/** Joins and pays for n players, then starts. */
function startedRoom(n: number, stake = 100) {
  const room = betRoom(n, stake);
  const tokens: string[] = [];
  for (let i = 0; i < n; i++) {
    const j = room.join(undefined, `P${i + 1}`);
    if (!j.ok) throw new Error('join failed');
    room.recordStake(j.token, `acct-${i}`);
    tokens.push(j.token);
  }
  const started = room.startGame(tokens[0]);
  if (!started.ok) throw new Error(started.error);
  return { room, tokens };
}

function finish(room: RoomCore, placings: number[]) {
  const data = room.snapshot();
  data.game = { ...data.game, phase: 'GAME_OVER', placings, winner: placings[0] };
}

describe('A room with a bet', () => {
  it('shows the stake and a pot that grows as players join', () => {
    const room = betRoom(3, 50);
    expect(room.betView()).toMatchObject({ stake: 50, pot: 0, guestRoom: false });
    const a = room.join(undefined, 'A');
    if (a.ok) room.recordStake(a.token, 'x');
    expect(room.betView()?.pot).toBe(50);
  });

  it('two players: the winner is paid the whole pot, once', () => {
    const { room } = startedRoom(2);
    finish(room, [1, 0]);
    const prizes = room.settleWinnings();
    expect(prizes).toEqual([expect.objectContaining({ account: 'acct-1', amount: 200, seat: 1 })]);
    expect(room.settleWinnings()).toBeNull(); // not paid twice
    expect(room.betView()?.payouts).toEqual({ 1: 200 });
  });

  it('a guest in the room pays nothing and wins nothing: the pot goes to those who paid', () => {
    const room = betRoom(2, 100);
    const a = room.join(undefined, 'Acct');
    const g = room.join(undefined, 'Guest');
    if (!a.ok || !g.ok) throw new Error('join failed');
    room.recordStake(a.token, 'acct-0'); // the guest records no stake
    expect(room.betView()?.pot).toBe(100);
    expect(room.startGame(a.token).ok).toBe(true);
    finish(room, [1, 0]); // the guest (seat 1) finishes first
    expect(room.settleWinnings()).toEqual([expect.objectContaining({ account: 'acct-0', amount: 100, seat: 0 })]);
  });

  it('three players: 60% and 40% to the first two finishers, nothing to the third', () => {
    const { room } = startedRoom(3);
    finish(room, [2, 0, 1]);
    const prizes = room.settleWinnings()!;
    expect(prizes.map((p) => [p.account, p.amount])).toEqual(expect.arrayContaining([['acct-2', 180], ['acct-0', 120]]));
    expect(prizes).toHaveLength(2);
  });

  it('a game that never finishes gives every stake back, once', () => {
    const { room } = startedRoom(2, 40);
    const back = room.refundAll();
    expect(back.map((b) => [b.account, b.amount])).toEqual([['acct-0', 40], ['acct-1', 40]]);
    expect(room.refundAll()).toEqual([]);
  });

  it('a player who leaves the lobby before the start gets the stake back and the place is free', () => {
    const room = betRoom(3, 100);
    const a = room.join(undefined, 'A');
    const b = room.join(undefined, 'B');
    if (!a.ok || !b.ok) throw new Error('join');
    room.recordStake(a.token, 'acct-a');
    room.recordStake(b.token, 'acct-b');
    const back = room.leaveLobby(b.token);
    expect(back).toMatchObject({ account: 'acct-b', amount: 100 });
    expect(room.betView()?.pot).toBe(100);
    expect(room.holdsPlace(b.token)).toBe(false);
    expect(room.waitingFor()).toContain(1);
    // leaving twice gives nothing twice
    expect(room.leaveLobby(b.token)).toBeNull();
  });

  it('once the game has started a leaver is not refunded, and nobody new can take the place', () => {
    const { room, tokens } = startedRoom(2);
    expect(room.leaveLobby(tokens[1])).toBeNull();
    expect(room.join(undefined, 'Late', Date.now(), [tokens[0]])).toMatchObject({ ok: false });
  });

  it('a bet game is played once: no rematch', () => {
    const { room, tokens } = startedRoom(2);
    finish(room, [0, 1]);
    expect(room.voteRematch(tokens[0], tokens)).toMatchObject({ ok: false });
  });

  it('a room without a bet has no coins at all', () => {
    const room = RoomCore.create({ roomId: 'FREE01', totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false, lobby: { players: 2, teamSize: 1, teamMode: false } });
    expect(room.betView()).toBeNull();
    expect(room.settleWinnings()).toBeNull();
    expect(room.refundAll()).toEqual([]);
  });
});

describe('A waiting player who drops out of a bet room', () => {
  it('keeps the place for a while, and loses it (with a refund) after the grace', () => {
    const room = betRoom(2, 100);
    const a = room.join(undefined, 'Host');
    if (!a.ok) throw new Error('join failed');
    room.recordStake(a.token, 'acct-0');
    expect(room.markLobbyAbsent(a.token, 1000)).toBe(true);
    // Back before the grace ends: the place is still theirs, nothing is refunded.
    expect(room.sweepLobbyAbsent(2000, 5000, [])).toEqual([]);
    const again = room.join(a.token, 'Host');
    expect(again.ok && again.token).toBe(a.token);
    // Gone for good: after the grace the place is freed and the stake comes back.
    room.markLobbyAbsent(a.token, 1000);
    const back = room.sweepLobbyAbsent(7000, 5000, []);
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ account: 'acct-0', amount: 100 });
  });
});
