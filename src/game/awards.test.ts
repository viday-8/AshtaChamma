import { applyAction } from './gameEngine';
import { gameAwards } from './awards';
import { makeGame } from './fixtures';

describe('Game-over awards', () => {
  it('count throws and power throws as they happen', () => {
    let g = makeGame({ total: 2, humans: 2 });
    const r = applyAction(g, { type: 'THROW', seat: 0, source: { kind: 'test', value: 6 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    g = r.state;
    expect(g.stats?.throws).toEqual([1, 0]);
    expect(g.stats?.powers).toEqual([1, 0]);
  });

  it('name the top killer, the luckiest thrower and the unluckiest, with ties shared', () => {
    let g = makeGame({ total: 3, humans: 2 });
    g = { ...g, captures: [2, 0, 2], stats: { throws: [5, 4, 6], powers: [0, 3, 1], lost: [0, 4, 0] } };
    const a = gameAwards(g);
    const by = (k: string) => a.awards.find((x) => x.key === k);
    expect(by('killer')?.names).toHaveLength(2);
    expect(by('lucky')?.names).toEqual([g.config.seats[1].name]);
    expect(by('unlucky')?.value).toBe(4);
    expect(a.totalThrows).toBe(15);
  });

  it('skip an award nobody earned', () => {
    const g = makeGame({ total: 2, humans: 2 });
    expect(gameAwards(g).awards).toEqual([]);
  });
});
