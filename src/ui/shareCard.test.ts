import { buildShareLines } from './shareCard';

describe('The share picture text', () => {
  const placings = [
    { seat: 0, name: 'Asha', color: '#d8362a', centre: 7, kills: 3 },
    { seat: 1, name: 'Ravi', color: '#3b82c4', centre: 4, kills: 1 },
  ];
  it('names the winner, every place, the awards and the totals', () => {
    const lines = buildShareLines(placings, {
      awards: [{ key: 'killer', title: 'Top killer', names: ['Asha'], value: 3, unit: 'kills' }],
      totalThrows: 80,
      turns: 40,
    });
    expect(lines.title).toBe('Asha wins!');
    expect(lines.places.map((p) => p.name)).toEqual(['Asha', 'Ravi']);
    expect(lines.places[1].detail).toBe('Centre 4 · Kills 1');
    expect(lines.awards).toEqual(['Top killer: Asha · 3 kills']);
    expect(lines.footer).toBe('80 throws · 40 turns');
  });
  it('still works with no awards', () => {
    const lines = buildShareLines(placings);
    expect(lines.awards).toEqual([]);
    expect(lines.footer).toBe('');
  });
});
