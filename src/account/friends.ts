import { useSyncExternalStore } from 'react';
import { authFetch, getAdminSession, getSession } from '../admin/session';
import { refreshCoins } from './coins';

/** Friends and coin requests, as the server keeps them. The page only asks; the server decides. */
export interface Person { username: string; displayName: string }
/** What a friend is doing now. A friend who is not in the game, or who hides, is offline. */
export type Status = 'offline' | 'online' | 'lobby' | 'playing';
export interface Friend extends Person { /** The admin, in a player's list (added by the admin). */ admin?: boolean; /** For the admin's own list: this player has been added as a friend. */ added?: boolean; status?: Status; /** When they were last in the game (ms), if they have been and do not hide it. */ lastSeen?: number; /** The room they are playing in right now (so you can watch). */ room?: string }
export type Relation = 'none' | 'friend' | 'sent' | 'received' | 'blocked';
export interface Found extends Person { relation: Relation }
export interface AskView extends Person { id: string; amount: number; at: number }
export interface FriendsView {
  friends: Friend[];
  incoming: Person[];
  outgoing: Person[];
  asksToMe: AskView[];
  myAsks: AskView[];
  sentToday: number;
  cap: number;
}

const EMPTY: FriendsView = { friends: [], incoming: [], outgoing: [], asksToMe: [], myAsks: [], sentToday: 0, cap: 0 };
let view: FriendsView = EMPTY;
const listeners = new Set<() => void>();

function set(next: FriendsView): void {
  view = next;
  listeners.forEach((l) => l());
}

/** Reads the friends list and waiting requests. Quiet when signed out or when the server cannot be reached. */
export async function refreshFriends(): Promise<void> {
  if (!getSession() || (typeof import.meta !== 'undefined' && import.meta.env.MODE === 'test')) {
    if (!getSession()) set(EMPTY);
    return;
  }
  // The admin's list is every signed-in player (the server builds it); the admin has no requests.
  const res = await authFetch<FriendsView>('/api/friends');
  if (res.ok) set(res.data);
}

export function useFriends(): FriendsView {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => view,
    () => EMPTY,
  );
}

/** How many things wait for this player (friend requests and coin requests). */
export const waitingCount = (v: FriendsView): number => v.incoming.length + v.asksToMe.length;

type Outcome = { ok: true } | { ok: false; error: string };

async function post(path: string, body: Record<string, unknown>, after: 'friends' | 'both' = 'friends'): Promise<Outcome> {
  const res = await authFetch<unknown>(path, { method: 'POST', body });
  if (!res.ok) return res;
  await Promise.all([refreshFriends(), after === 'both' ? refreshCoins() : Promise.resolve()]);
  return { ok: true };
}

export async function searchPlayers(q: string): Promise<Found[]> {
  const res = await authFetch<Found[]>(`/api/friends/search?q=${encodeURIComponent(q.trim().toLowerCase())}`);
  return res.ok && Array.isArray(res.data) ? res.data : [];
}
export const requestFriend = (username: string) => post('/api/friends/request', { username });
export const answerFriend = (username: string, accept: boolean) => post('/api/friends/answer', { username, accept });
export const removeFriend = (username: string) => post('/api/friends/remove', { username });
/** `key` stays the same for one tap, so a retry cannot send the coins twice. */
export const sendCoinsTo = (username: string, amount: number, key: string) => post('/api/coins/send', { username, amount, ref: key }, 'both');
export const askFriendForCoins = (username: string, amount: number) => post('/api/coins/ask', { username, amount });
export const answerCoinAsk = (askId: string, accept: boolean) => post('/api/coins/ask/answer', { askId, accept }, 'both');
export const cancelCoinAsk = (askId: string) => post('/api/coins/ask/cancel', { askId });

/** The small card another player sees: coins, games played, games won, and how we are related. */
export interface ProfileCard extends Person {
  avatar?: string | null;
  coins: number;
  played: number;
  won: number;
  xp?: number;
  kills?: number;
  deaths?: number;
  relation: 'none' | 'friend' | 'sent' | 'received';
  blocked: boolean;
}
export async function fetchProfile(username: string): Promise<ProfileCard | null> {
  const res = await authFetch<ProfileCard>(`/api/friends/profile?username=${encodeURIComponent(username)}`);
  return res.ok ? res.data : null;
}
export const blockPlayer = (username: string) => post('/api/friends/block', { username });
export const unblockPlayer = (username: string) => post('/api/friends/unblock', { username });
export const REPORT_REASONS = ['cheating', 'abuse', 'spam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const reportPlayer = (username: string, reason: ReportReason, roomId: string) => post('/api/friends/report', { username, reason, roomId });

/** A friend asking this player to join a room. */
export interface Invite { id: string; roomId: string; username: string; displayName: string; at: number }
let invites: Invite[] = [];
const inviteListeners = new Set<() => void>();
function setInvites(next: Invite[]): void {
  if (next.length === invites.length && next.every((n, i) => n.id === invites[i].id)) return;
  invites = next;
  inviteListeners.forEach((l) => l());
}
export function useInvites(): Invite[] {
  return useSyncExternalStore(
    (cb) => {
      inviteListeners.add(cb);
      return () => inviteListeners.delete(cb);
    },
    () => invites,
    () => [],
  );
}

/** Tells the server what this player is doing, so friends can see it. The reply carries any invitations. Quiet on any failure. */
export async function sendPresence(state: 'online' | 'lobby' | 'playing', hidden: boolean, room?: string): Promise<void> {
  if (!getSession() || getAdminSession() || (typeof import.meta !== 'undefined' && import.meta.env.MODE === 'test')) return;
  const res = await authFetch<{ invites?: Invite[] }>('/api/friends/beat', { method: 'POST', body: { state, hidden, ...(room ? { room } : {}) } });
  if (res.ok) setInvites(res.data.invites ?? []);
}

/** Asks friends (who are online) to join a room. */
export const inviteFriends = (usernames: string[], roomId: string) => post('/api/friends/invite', { usernames, roomId });
/** The invited player joined or said no: the invitation goes away. */
export async function answerInvite(inviteId: string): Promise<void> {
  setInvites(invites.filter((i) => i.id !== inviteId));
  await authFetch('/api/friends/invite/answer', { method: 'POST', body: { inviteId } });
}

/** "Watch" on a friend who is playing: the app opens that game as a spectator. */
export const WATCH_EVENT = 'chintapikkala:watch';
export const requestWatch = (roomId: string): void => { window.dispatchEvent(new CustomEvent<string>(WATCH_EVENT, { detail: roomId })); };
