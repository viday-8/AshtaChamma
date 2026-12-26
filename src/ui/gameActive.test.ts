import { gameActive, setGameActive } from './gameActive';

describe('gameActive', () => {
  it('tells listeners when a game starts and ends, and only on a change', () => {
    let calls = 0;
    const off = gameActive.subscribe(() => { calls += 1; });
    setGameActive(true); setGameActive(true);
    expect(gameActive.snapshot()).toBe(true);
    setGameActive(false);
    expect(gameActive.snapshot()).toBe(false);
    expect(calls).toBe(2);
    off();
  });
});
