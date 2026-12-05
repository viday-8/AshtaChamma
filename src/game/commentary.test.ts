import { commentate } from './commentary';

describe('Live-feed commentary', () => {
  it('dresses up a kill with both names, and never changes for the same line', () => {
    const text = "Asha killed Ravi's coin 3. It goes home.";
    const said = commentate(text, 1);
    expect(said).toContain('Asha');
    expect(said).toContain('Ravi');
    expect(commentate(text, 1)).toBe(said);
  });

  it('keeps every wording true to the facts', () => {
    for (let n = 0; n < 6; n++) {
      expect(commentate('Ravi threw 7 (power).', n)).toContain('7');
      expect(commentate("Ravi's 4 has no move, so it is cancelled.", n)).toContain('4');
      expect(commentate('Ravi brought a coin to the centre.', n)).toContain('Ravi');
    }
  });

  it('leaves lines without a playful version alone', () => {
    expect(commentate('Game started.', 0)).toBe('Game started.');
    expect(commentate('Ravi throws again.', 2)).toBe('Ravi throws again.');
  });
});
