/**
 * What each signed-in player is doing right now, for their friends' list. Kept in memory: every open copy of the game
 * sends a beat every few seconds, and a player who stops beating counts as offline. A player who chose "Appear offline"
 * still beats (so they can use the game) but is shown as offline to everyone.
 */
export type Activity = 'online' | 'lobby' | 'playing';
export type Status = Activity | 'offline';

interface Beat {
  state: Activity;
  hidden: boolean;
  at: number;
  /** The room the player is playing in (so a friend can watch). */
  room?: string;
}

export const PRESENCE_TTL_MS = 45_000;
const ACTIVITIES: readonly Activity[] = ['online', 'lobby', 'playing'];

export const cleanActivity = (raw: unknown): Activity | null => ACTIVITIES.find((a) => a === raw) ?? null;

export class PresenceBook {
  private beats = new Map<string, Beat>();

  beat(id: string, state: Activity, hidden: boolean, now: number, room?: string): void {
    this.beats.set(id, { state, hidden, at: now, ...(room ? { room } : {}) });
    if (this.beats.size > 5000) this.sweep(now);
  }

  /** The room a player is playing in right now, for friends who want to watch (nothing for someone who appears offline). */
  roomOf(id: string, now: number): string | undefined {
    const b = this.beats.get(id);
    return b && !b.hidden && b.state === 'playing' && now - b.at <= PRESENCE_TTL_MS ? b.room : undefined;
  }

  /** The player closed the game or signed out. */
  leave(id: string): void {
    this.beats.delete(id);
  }

  statusOf(id: string, now: number): Status {
    const b = this.beats.get(id);
    if (!b || b.hidden || now - b.at > PRESENCE_TTL_MS) return 'offline';
    return b.state;
  }

  /** How many signed-in players are on the game right now, by what they are doing (for the admin; hidden ones count too). */
  counts(now: number): { online: number; lobby: number; playing: number } {
    const out = { online: 0, lobby: 0, playing: 0 };
    for (const b of this.beats.values()) if (now - b.at <= PRESENCE_TTL_MS) out[b.state] += 1;
    return out;
  }

  private sweep(now: number): void {
    for (const [id, b] of this.beats) if (now - b.at > PRESENCE_TTL_MS) this.beats.delete(id);
  }
}

/** A friend asking another to join a room. */
export interface Invite {
  id: string;
  /** The player who invited. */
  from: string;
  to: string;
  roomId: string;
  at: number;
}

export const INVITE_TTL_MS = 120_000;
const MAX_WAITING = 10;

/** Waiting invites, kept in memory like the status (an invite that nobody answers in two minutes is gone). */
export class InviteBook {
  private list: Invite[] = [];

  /** Adds an invite. The same sender asking the same player into the same room again just renews it. */
  add(from: string, to: string, roomId: string, id: string, now: number): boolean {
    this.prune(now);
    const same = this.list.find((i) => i.from === from && i.to === to && i.roomId === roomId);
    if (same) {
      same.at = now;
      return true;
    }
    if (this.list.filter((i) => i.to === to).length >= MAX_WAITING) return false;
    this.list.push({ id, from, to, roomId, at: now });
    return true;
  }

  waitingFor(to: string, now: number): Invite[] {
    this.prune(now);
    return this.list.filter((i) => i.to === to);
  }

  /** The invited player answered (joined or declined): the invite goes away. */
  answer(to: string, id: string): Invite | null {
    const i = this.list.find((x) => x.id === id && x.to === to) ?? null;
    if (i) this.list = this.list.filter((x) => x !== i);
    return i;
  }

  /** A blocked or removed friend's invites are dropped. */
  dropBetween(x: string, y: string): void {
    this.list = this.list.filter((i) => !((i.from === x && i.to === y) || (i.from === y && i.to === x)));
  }

  private prune(now: number): void {
    this.list = this.list.filter((i) => now - i.at < INVITE_TTL_MS);
  }
}
