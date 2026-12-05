import { RoomCore } from './roomCore';

/** A started two-player online room whose game is over. */
function finishedRoom() {
  const room = RoomCore.create({
    roomId: 'REMAT1',
    totalSeats: 2,
    humanCount: 2,
    names: [],
    botLevel: 'mixed',
    teamMode: false,
    lobby: { players: 2, teamSize: 1, teamMode: false },
  });
  const a = room.join(undefined, 'Ann');
  const b = room.join(undefined, 'Bob');
  if (!a.ok || !b.ok) throw new Error('join failed');
  expect(room.startGame(a.token).ok).toBe(true);
  const data = room.snapshot();
  data.game = { ...data.game, phase: 'GAME_OVER', placings: [0, 1], winner: 0, version: 40 };
  return { room, a: a.token, b: b.token };
}

describe('Online rematch', () => {
  it('is refused while the game is still being played', () => {
    const { room, a, b } = finishedRoom();
    room.snapshot().game = { ...room.snapshot().game, phase: 'AWAIT_THROW' };
    expect(room.voteRematch(a, [a, b]).ok).toBe(false);
  });

  it('waits for everyone in the room, then starts a fresh game with the same players', () => {
    const { room, a, b } = finishedRoom();
    const first = room.voteRematch(a, [a, b]);
    expect(first.ok && first.restarted).toBe(false);
    expect(room.rematchView([a, b])).toEqual({ seats: [0], needed: 2 });
    const second = room.voteRematch(b, [a, b]);
    expect(second.ok && second.restarted).toBe(true);
    const game = room.state();
    expect(game.phase).toBe('AWAIT_THROW');
    expect(game.placings).toEqual([]);
    expect(game.version).toBeGreaterThan(40);
    expect(game.config.seats.map((s) => s.name)).toEqual(['Ann', 'Bob']);
    expect(room.rematchView([a, b])).toBeNull();
  });

  it('counts one vote per seat, however many times it is pressed', () => {
    const { room, a, b } = finishedRoom();
    room.voteRematch(a, [a, b]);
    room.voteRematch(a, [a, b]);
    expect(room.rematchView([a, b])?.seats).toEqual([0]);
  });

  it('starts when the players who stayed have all voted and the other one left', () => {
    const { room, a, b } = finishedRoom();
    room.voteRematch(a, [a, b]);
    // Bob leaves: only Ann remains, so there is nobody to play against.
    expect(room.rematchAfterLeave([a])).toBe(false);
    expect(room.state().phase).toBe('GAME_OVER');
  });
});
