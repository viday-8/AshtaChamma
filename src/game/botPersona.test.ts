import { lineFor, personaOf } from './botPersona';

describe('bot personalities', () => {
  it('a seat keeps its personality, and different seats can differ', () => {
    expect(personaOf(1).id).toBe(personaOf(1).id);
    expect(new Set([0, 1, 2].map((s) => personaOf(s).id)).size).toBe(3);
  });
  it('picks a line for what happened', () => {
    expect(lineFor(0, 'kill', 0)).toBe('Too easy!');
    expect(lineFor(0, 'kill', 0.99)).toBe('Go home, little coin!');
    expect(lineFor(2, 'win', 0.5)).toBe('The prophecy is fulfilled!');
  });
});
