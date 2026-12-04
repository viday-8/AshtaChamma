import { applyAction, settlePlacings } from './gameEngine';
import { makeGame, placeCoin } from './fixtures';
import type { GameState } from './types';

/** Puts every coin of a seat at the centre. */
function finishSeat(g: GameState, seat: number): GameState {
  let s = g;
  for (let i = 0; i < 7; i++) s = placeCoin(s, `s${seat}-c${i}`, { state: 'FINISHED', pathIndex: 49 });
  return s;
}

describe('Finishing places', () => {
  it('in a 2-player game the first to finish wins and the game ends', () => {
    let g = finishSeat(makeGame({ total: 2, humans: 1 }), 0);
    g = settlePlacings(g);
    expect(g.phase).toBe('GAME_OVER');
    expect(g.winner).toBe(0);
    expect(g.placings).toEqual([0, 1]);
  });

  it('in a 3-player game the first finisher is placed and the game goes on', () => {
    let g = finishSeat(makeGame({ total: 3, humans: 1 }), 0);
    g = settlePlacings(g);
    expect(g.phase).not.toBe('GAME_OVER');
    expect(g.placings).toEqual([0]);
  });

  it('the 2nd finisher is placed; the last seat left is placed 3rd and the game ends', () => {
    let g = finishSeat(makeGame({ total: 3, humans: 1 }), 0);
    g = settlePlacings(g);
    g = finishSeat(g, 2);
    g = settlePlacings(g);
    expect(g.phase).toBe('GAME_OVER');
    expect(g.placings).toEqual([0, 2, 1]);
    expect(g.winner).toBe(0);
  });

  it('a finished seat takes no more turns', () => {
    let g = makeGame({ total: 3, humans: 3 });
    g = { ...g, placings: [0], currentSeat: 2, phase: 'AWAIT_THROW', pending: [], turnThrows: [] };
    const r = applyAction(g, { type: 'THROW', seat: 2, source: { kind: 'test', value: 2 } } as never);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.currentSeat).toBe(1);
  });
});
