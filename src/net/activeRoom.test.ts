import { beforeEach, describe, expect, it } from 'vitest';
import { forgetActiveRoom, recallActiveRoom, rememberActiveRoom } from './activeRoom';

describe('active room', () => {
  beforeEach(() => window.localStorage.clear());

  it('is remembered until the player leaves on purpose', () => {
    expect(recallActiveRoom()).toBeNull();
    rememberActiveRoom('ABC123');
    expect(recallActiveRoom()).toBe('ABC123');
    forgetActiveRoom();
    expect(recallActiveRoom()).toBeNull();
  });

  it('is dropped when it is very old', () => {
    window.localStorage.setItem('chintapikkala.activeRoom', JSON.stringify({ roomId: 'OLD', at: Date.now() - 7 * 3600 * 1000 }));
    expect(recallActiveRoom()).toBeNull();
  });
});
