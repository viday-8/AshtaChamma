import { XP_PER_LEVEL, gameXp, levelOf, xpIntoLevel } from './xp';
import { quipsFor } from './quips';
import { makeGame } from './fixtures';
import type { GameState } from './types';

const finished = (patch: Partial<GameState> = {}): GameState => ({ ...makeGame({ total: 2, humans: 2 }), phase: 'GAME_OVER', placings: [0, 1], winner: 0, ...patch });

describe('levels', () => {
  it('start at level 1 and gain one level for every 50 XP', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(49)).toBe(1);
    expect(levelOf(50)).toBe(2);
    expect(levelOf(149)).toBe(3);
    expect(xpIntoLevel(120)).toBe(20);
    expect(XP_PER_LEVEL).toBe(50);
  });
});

describe('XP for a game', () => {
  it('is nothing until the game is over', () => {
    expect(gameXp({ ...finished(), phase: 'AWAIT_THROW' }, 0).total).toBe(0);
  });
  it('pays big moments more than small ones, and the winner more than the rest', () => {
    const g = finished({ captures: [4, 0], stats: { throws: [9, 9], powers: [2, 0], lost: [0, 3] } });
    const win = gameXp(g, 0);
    const lose = gameXp(g, 1);
    expect(win.total).toBeGreaterThan(lose.total);
    const by = (r: typeof win, k: string) => r.items.find((i) => i.key === k)?.xp ?? 0;
    expect(by(win, 'place')).toBeGreaterThan(by(win, 'kills') / 4);
    expect(by(win, 'kills')).toBe(12);
    expect(by(win, 'hat-trick')).toBeGreaterThan(0);
    expect(by(win, 'powers')).toBe(2);
  });
  it('never takes XP away: a loss with every coin lost still earns something, and nothing is negative', () => {
    const g = finished({ captures: [5, 0], stats: { throws: [9, 9], powers: [0, 0], lost: [0, 7] } });
    const r = gameXp(g, 1);
    expect(r.total).toBeGreaterThan(0);
    expect(r.items.every((i) => i.xp > 0)).toBe(true);
  });
  it('rewards slipping past every kill only when the others were hunting', () => {
    const hunted = gameXp(finished({ captures: [0, 3], stats: { throws: [5, 5], powers: [0, 0], lost: [0, 0] } }), 0);
    expect(hunted.items.some((i) => i.key === 'untouched')).toBe(true);
    const quiet = gameXp(finished({ captures: [0, 0], stats: { throws: [5, 5], powers: [0, 0], lost: [0, 0] } }), 0);
    expect(quiet.items.some((i) => i.key === 'untouched')).toBe(false);
  });
});

describe('end-of-game quips', () => {
  it('are steady for one game and tease only the last place', () => {
    const g = finished({ captures: [3, 0], turnNumber: 12 });
    const a = quipsFor(g);
    expect(quipsFor(g)).toEqual(a);
    expect(a.winner.length).toBeGreaterThan(0);
    expect(a.last).not.toBeNull();
  });
});

import { xpEvents } from './xp';
describe('XP while the game is on', () => {
  it('shows what a kill, a coin in the centre and a power throw are worth, and nothing for no change', () => {
    const a = makeGame({ total: 2, humans: 2 });
    expect(xpEvents(a, a)).toEqual([]);
    const b: GameState = { ...a, captures: [1, 0], stats: { throws: [1, 0], powers: [1, 0], lost: [0, 0] } };
    expect(xpEvents(a, b)).toEqual([{ seat: 0, xp: 3 + 1 }]);
    const coins = a.coins.map((c, i) => (i === 0 ? { ...c, state: 'FINISHED' as const } : c));
    expect(xpEvents(a, { ...a, coins })).toEqual([{ seat: a.coins[0].seat, xp: 4 }]);
  });
  it('adds the hat-trick bonus when the third kill lands', () => {
    const a = { ...makeGame({ total: 2, humans: 2 }), captures: [2, 0] };
    expect(xpEvents(a, { ...a, captures: [3, 0] })).toEqual([{ seat: 0, xp: 3 + 8 }]);
  });
});
