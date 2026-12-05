import { isReaction } from './reactions';

describe('Reactions the server accepts', () => {
  it('accepts an emoji from the list, a number 1 to 14, and an attack on another seat', () => {
    expect(isReaction({ kind: 'emoji', emoji: '😂' }, 4)).toBe(true);
    expect(isReaction({ kind: 'need', value: 7 }, 4)).toBe(true);
    expect(isReaction({ kind: 'attack', attack: 'bomb', target: 2 }, 4)).toBe(true);
    expect(isReaction({ kind: 'attack', attack: 'pie', target: 1 }, 4)).toBe(true);
    expect(isReaction({ kind: 'phrase', index: 0 }, 4)).toBe(true);
  });

  it('refuses anything else: unknown emoji, numbers out of range, unknown attacks, seats that do not exist', () => {
    expect(isReaction({ kind: 'emoji', emoji: '💩' }, 4)).toBe(false);
    expect(isReaction({ kind: 'need', value: 15 }, 4)).toBe(false);
    expect(isReaction({ kind: 'attack', attack: 'nuke', target: 1 }, 4)).toBe(false);
    expect(isReaction({ kind: 'attack', attack: 'bomb', target: 4 }, 4)).toBe(false);
    expect(isReaction({ kind: 'phrase', index: 99 }, 4)).toBe(false);
    expect(isReaction({ kind: 'phrase', index: -1 }, 4)).toBe(false);
    expect(isReaction(null, 4)).toBe(false);
  });
});
