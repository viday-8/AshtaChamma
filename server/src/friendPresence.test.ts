import { describe, expect, it } from 'vitest';
import { INVITE_TTL_MS, InviteBook, PRESENCE_TTL_MS, PresenceBook, cleanActivity } from './friendPresence';

describe('friends presence', () => {
  it('shows what a player is doing, and offline once they stop beating', () => {
    const b = new PresenceBook();
    expect(b.statusOf('a', 0)).toBe('offline');
    b.beat('a', 'lobby', false, 100);
    expect(b.statusOf('a', 200)).toBe('lobby');
    b.beat('a', 'playing', false, 300);
    expect(b.statusOf('a', 400)).toBe('playing');
    expect(b.statusOf('a', 300 + PRESENCE_TTL_MS + 1)).toBe('offline');
  });
  it('shows a player who appears offline as offline, and forgets a player who leaves', () => {
    const b = new PresenceBook();
    b.beat('a', 'online', true, 1);
    expect(b.statusOf('a', 2)).toBe('offline');
    b.beat('c', 'online', false, 1);
    b.leave('c');
    expect(b.statusOf('c', 2)).toBe('offline');
  });
  it('accepts only known activities', () => {
    expect(cleanActivity('playing')).toBe('playing');
    expect(cleanActivity('banana')).toBeNull();
  });
});

describe('invites', () => {
  it('waits for the invited player, renews a repeat, and expires', () => {
    const b = new InviteBook();
    expect(b.add('a', 'b', 'ABC234', 'i1', 0)).toBe(true);
    expect(b.add('a', 'b', 'ABC234', 'i2', 10)).toBe(true);
    expect(b.waitingFor('b', 20)).toHaveLength(1);
    expect(b.waitingFor('a', 20)).toHaveLength(0);
    expect(b.waitingFor('b', 10 + INVITE_TTL_MS + 1)).toHaveLength(0);
  });
  it('is removed when answered, and only by the invited player', () => {
    const b = new InviteBook();
    b.add('a', 'b', 'ABC234', 'i1', 0);
    expect(b.answer('c', 'i1')).toBeNull();
    expect(b.answer('b', 'i1')?.roomId).toBe('ABC234');
    expect(b.waitingFor('b', 1)).toHaveLength(0);
  });
  it('drops invites between two players who block each other', () => {
    const b = new InviteBook();
    b.add('a', 'b', 'ABC234', 'i1', 0);
    b.dropBetween('b', 'a');
    expect(b.waitingFor('b', 1)).toHaveLength(0);
  });
  it('holds at most ten waiting invites for a player', () => {
    const b = new InviteBook();
    for (let i = 0; i < 10; i++) expect(b.add(`p${i}`, 'z', 'ABC234', `i${i}`, 0)).toBe(true);
    expect(b.add('p10', 'z', 'ABC234', 'i10', 0)).toBe(false);
  });
});

describe('The room a friend is playing in', () => {
  it('is shown only while they are playing and not hiding', () => {
    const b = new PresenceBook();
    b.beat('a', 'playing', false, 1000, 'ABCDEF');
    expect(b.roomOf('a', 2000)).toBe('ABCDEF');
    b.beat('h', 'playing', true, 1000, 'ABCDEF');
    expect(b.roomOf('h', 2000)).toBeUndefined();
    b.beat('l', 'lobby', false, 1000, 'ABCDEF');
    expect(b.roomOf('l', 2000)).toBeUndefined();
    expect(b.roomOf('a', 1000 + PRESENCE_TTL_MS + 1)).toBeUndefined();
  });
});
