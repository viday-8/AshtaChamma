import { HEROES, decreeFor, heroOf } from './heroes';

describe('Doomsday heroes', () => {
  it('each seat has its own hero and the choice wraps safely', () => {
    expect(new Set(HEROES.map((h) => h.id)).size).toBe(4);
    expect(heroOf(0).name).toBe('Magneto');
    expect(heroOf(1).name).toBe('Thor');
    expect(heroOf(4).id).toBe(heroOf(0).id);
    expect(heroOf(-1).id).toBe(heroOf(3).id);
  });

  it("Doom's decree names the heroes and is the same for every player", () => {
    const line = decreeFor(1, 0, 7);
    expect(line).toBe(decreeFor(1, 0, 7));
    expect(line).toMatch(/Magneto/);
    expect(new Set([0, 1, 2, 3].map((n) => decreeFor(1, 0, n))).size).toBe(4);
  });
});
