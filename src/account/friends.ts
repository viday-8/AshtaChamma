import { useSyncExternalStore } from 'react';
import { authFetch, getAdminSession, getSession } from '../admin/session';
import { refreshCoins } from './coins';

/** Friends and coin requests, as the server keeps them. The page only asks; the server decides. */
export interface Person { username: string; displayName: string }
export type Relation = 'none' | 'friend' | 'sent' | 'received';
export interface Found extends Person { relation: Relation }
export interface AskView extends Person { id: string; amount: number; at: number }
export interface FriendsView {
  friends: Person[];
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
  // The admin has no friends list (a refused call would sign the admin out), so only players ask.
  if (getAdminSession()) return;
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
