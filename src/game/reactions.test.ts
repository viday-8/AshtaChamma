import { isReaction } from './reactions';

describe('Reactions the server accepts', () => {
  it('accepts an emoji from the list, a number 1 to 14, and an attack on another seat', () => {
    expect(isReaction({ kind: 'emoji', emoji: '😂' }, 4)).toBe(true);
    expect(isReaction({ kind: 'need', value: 7 }, 4)).toBe(true);
    expect(isReaction({ kind: 'attack', attack: 'bomb', target: 2 }, 4)).toBe(true);
    expect(isReaction({ kind: 'attack', attack: 'pie', target: 1 }, 4)).toBe(true);
    expect(isReaction({ kind: 'phrase', id: 'p0' }, 4)).toBe(true);
  });

  it('refuses anything else: unknown emoji, numbers out of range, unknown attacks, seats that do not exist', () => {
    expect(isReaction({ kind: 'emoji', emoji: '💩' }, 4)).toBe(false);
    expect(isReaction({ kind: 'need', value: 15 }, 4)).toBe(false);
    expect(isReaction({ kind: 'attack', attack: 'nuke', target: 1 }, 4)).toBe(false);
    expect(isReaction({ kind: 'attack', attack: 'bomb', target: 4 }, 4)).toBe(false);
    expect(isReaction({ kind: 'phrase', id: 'p99' }, 4)).toBe(false);
    expect(isReaction({ kind: 'phrase', id: 5 }, 4)).toBe(false);
    expect(isReaction(null, 4)).toBe(false);
  });
});

describe('Voice reactions', () => {
  it('accept a clip from the voice list and nothing else', async () => {
    const { isReaction, VOICE_CLIPS } = await import('./reactions');
    expect(isReaction({ kind: 'voice', clip: VOICE_CLIPS[0].id }, 2)).toBe(true);
    // Every clip is a normal voice reaction now, including the ones that used to play on kills and revenge.
    for (const id of ['kill', 'double', 'triple', 'revenge', 'centre']) expect(isReaction({ kind: 'voice', clip: id }, 2), id).toBe(true);
    expect(VOICE_CLIPS).toHaveLength(15);
    expect(isReaction({ kind: 'voice', clip: 'nope' }, 2)).toBe(false);
    expect(isReaction({ kind: 'voice' }, 2)).toBe(false);
  });
});

describe('Reactions follow the list the admin keeps', () => {
  const allowed = { emoji: ['🔥'], phrase: ['c_0123456789abcdef'], voice: ['c_fedcba9876543210'] };

  it('accept an item the admin added, and refuse a built-in one he took out', async () => {
    const { isReaction } = await import('./reactions');
    expect(isReaction({ kind: 'emoji', emoji: '🔥' }, 2, allowed)).toBe(true);
    expect(isReaction({ kind: 'emoji', emoji: '😂' }, 2, allowed)).toBe(false);
    expect(isReaction({ kind: 'phrase', id: 'c_0123456789abcdef' }, 2, allowed)).toBe(true);
    expect(isReaction({ kind: 'phrase', id: 'p0' }, 2, allowed)).toBe(false);
    expect(isReaction({ kind: 'voice', clip: 'c_fedcba9876543210' }, 2, allowed)).toBe(true);
    expect(isReaction({ kind: 'voice', clip: 'flash' }, 2, allowed)).toBe(false);
  });
});
