import { applyAction } from './gameEngine';
import { makeGame, placeCoin } from './fixtures';

function throwWith(game: ReturnType<typeof makeGame>, value: number) {
  const r = applyAction(game, { type: 'THROW', seat: game.currentSeat, source: { kind: 'test', value } });
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

describe('Opening combination: 5 and 11 with all coins at home', () => {
  it('5 then 11 draws all seven coins at once', () => {
    let s = makeGame({ total: 2, humans: 1 });
    s = throwWith(s, 5);
    s = throwWith(s, 11); // power throws: the player keeps throwing
    s = throwWith(s, 3); // a normal throw ends the throwing
    expect(s.coins.filter((c) => c.seat === 0 && c.state === 'ON_BOARD')).toHaveLength(7);
    expect(s.coins.filter((c) => c.seat === 0 && c.state === 'ON_BOARD').every((c) => c.pathIndex === 0 || c.pathIndex === 3)).toBe(true);
  });

  it('11 then 5 also draws all seven coins', () => {
    let s = makeGame({ total: 2, humans: 1 });
    s = throwWith(s, 11);
    s = throwWith(s, 5);
    s = throwWith(s, 2);
    expect(s.coins.filter((c) => c.seat === 0 && c.state === 'HOME')).toHaveLength(0);
  });

  it('does not apply once a coin is already out', () => {
    let s = makeGame({ total: 2, humans: 1 });
    s = placeCoin(s, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
    s = throwWith(s, 5);
    s = throwWith(s, 11);
    s = throwWith(s, 2);
    // Only the normal way: 11 draws two, 5 draws one. Not all seven.
    expect(s.coins.filter((c) => c.seat === 0 && c.state === 'ON_BOARD').length).toBeLessThan(7);
  });

  it('5 and 6 (not 11) do not trigger it: a single coin comes out', () => {
    let s = makeGame({ total: 2, humans: 1 });
    s = throwWith(s, 5);
    s = throwWith(s, 6);
    s = throwWith(s, 3);
    expect(s.coins.filter((c) => c.seat === 0 && c.state === 'ON_BOARD').length).toBeLessThan(7);
  });
});
