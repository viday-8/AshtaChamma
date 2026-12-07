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

describe('Voice reactions', () => {
  it('accept a clip from the voice list and nothing else', async () => {
    const { isReaction, VOICE_CLIPS } = await import('./reactions');
    expect(isReaction({ kind: 'voice', clip: VOICE_CLIPS[0].id }, 2)).toBe(true);
    // The clips that play by themselves cannot be sent by hand.
    expect(isReaction({ kind: 'voice', clip: 'kill' }, 2)).toBe(false);
    expect(isReaction({ kind: 'voice', clip: 'nope' }, 2)).toBe(false);
    expect(isReaction({ kind: 'voice' }, 2)).toBe(false);
  });
});
