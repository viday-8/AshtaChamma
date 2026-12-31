import { useSyncExternalStore } from 'react';
import { GUEST_COINS, isUnlimited } from '../net/coins';
import { authFetch, getSession, useSession } from '../admin/session';

/**
 * The player's play coins, as the server counts them. This only shows the number; it never changes it. A guest has no
 * account, so a guest always sees the free coins every visit.
 */
let balance: number | null = null;
const listeners = new Set<() => void>();

function set(next: number | null): void {
  if (next === balance) return;
  balance = next;
  listeners.forEach((l) => l());
}

/** Asks the server for the balance (signed-in players only). Keeps the last number if the server cannot be reached. */
export async function refreshCoins(): Promise<void> {
  if (!getSession() || (typeof import.meta !== 'undefined' && import.meta.env.MODE === 'test')) {
    if (!getSession()) set(null);
    return;
  }
  const res = await authFetch<{ balance: number }>('/api/coins');
  if (res.ok && typeof res.data.balance === 'number') set(res.data.balance);
}

/** The number to show: the admin's unlimited balance shows as ∞. */
export const coinText = (n: number): string => (isUnlimited(n) ? '∞' : n.toLocaleString());

export interface Coins {
  /** What to show and bet with: the account's coins, or the guest's free coins. */
  balance: number;
  guest: boolean;
  /** False while a signed-in player's balance has not arrived yet (it shows 0 until then). */
  known: boolean;
}

export function useCoins(): Coins {
  const session = useSession();
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => balance,
    () => null,
  );
  return session ? { balance: value ?? 0, guest: false, known: value !== null } : { balance: GUEST_COINS, guest: true, known: true };
}

export type ShareResult =
  | { ok: true; balance: number; earned: boolean }
  | { ok: false; error: string; retryAt?: number };

/** The invitation text and link. */
export function inviteMessage(): { title: string; text: string; url: string } {
  const url = typeof window === 'undefined' ? '' : window.location.origin;
  return { title: 'Ashta Chamma', text: 'Play Ashta Chamma with me! Seven seeds, a chalk board and a throw that decides everything.', url };
}

/**
 * Shares the game's link (the share sheet on a phone, WhatsApp on a computer). A signed-in player who shares is
 * given the reward by the server (once in a while: the server decides). Closing the share sheet gives nothing.
 */
export async function shareGame(): Promise<ShareResult> {
  const msg = inviteMessage();
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share(msg);
    } else if (typeof window !== 'undefined') {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${msg.text} ${msg.url}`)}`, '_blank', 'noopener');
    }
  } catch {
    return { ok: false, error: 'Sharing was cancelled, so no coins were added.' };
  }
  if (!getSession()) return { ok: true, balance: GUEST_COINS, earned: false };
  const res = await authFetch<{ ok: boolean; balance: number; error?: string; retryAt?: number }>('/api/coins/invite', { method: 'POST', body: {} });
  if (!res.ok) return { ok: false, error: res.error };
  if (!res.data.ok) {
    set(res.data.balance);
    return { ok: false, error: res.data.error ?? 'You already got coins for sharing.', retryAt: res.data.retryAt };
  }
  set(res.data.balance);
  return { ok: true, balance: res.data.balance, earned: true };
}
