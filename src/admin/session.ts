import { useSyncExternalStore } from 'react';
import { API_BASE } from '../net/apiBase';

/**
 * Who is signed in on this device: a player (signed in with Google) or the admin. Only a signed
 * token is kept (never a password), and it stops working after a while: 12 hours for the admin,
 * 30 days for a player. A guest has no session at all.
 */
const KEY = 'chintapikkala.admin';

export interface AdminSession {
  token: string;
  /** The admin's username, or the player's account id. */
  user: string;
  expiresAt: number;
  /** Older saved sessions have no role: they are admin sessions. */
  role?: 'admin' | 'user';
}

const listeners = new Set<() => void>();
let cache: AdminSession | null | undefined;

function read(): AdminSession | null {
  if (cache !== undefined) return cache && cache.expiresAt > Date.now() ? cache : null;
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as AdminSession) : null;
    cache = parsed && typeof parsed.token === 'string' && parsed.expiresAt > Date.now() ? parsed : null;
  } catch {
    cache = null;
  }
  return cache;
}

/** Whoever is signed in (a player or the admin), or null for a guest. */
export function getSession(): AdminSession | null {
  return read();
}

/** The admin's session only: a player's session does not count. */
export function getAdminSession(): AdminSession | null {
  const s = read();
  return s && s.role !== 'user' ? s : null;
}

export function saveSession(session: AdminSession | null): void {
  cache = session;
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session));
    else localStorage.removeItem(KEY);
  } catch {
    // Private browsing may refuse storage: the sign-in then lasts until the page is closed.
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Draws again when someone signs in or out. */
export function useSession(): AdminSession | null {
  return useSyncExternalStore(subscribe, read);
}

export function useAdminSession(): AdminSession | null {
  const s = useSyncExternalStore(subscribe, read);
  return s && s.role !== 'user' ? s : null;
}

export async function adminLogin(username: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!API_BASE) return { ok: false, error: 'This build has no server address, so login is not available.' };
  try {
    const res = await fetch(`${API_BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const body = (await res.json().catch(() => null)) as { token?: string; user?: string; expiresAt?: number; error?: string } | null;
    if (!res.ok || !body?.token || !body.user || !body.expiresAt) return { ok: false, error: body?.error ?? 'Could not log in. Please try again.' };
    saveSession({ token: body.token, user: body.user, expiresAt: body.expiresAt, role: 'admin' });
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  }
}

export function signOut(): void {
  saveSession(null);
}

/** Older name, kept so the admin screens read the same. */
export const adminLogout = signOut;

/** Calls a signed-in endpoint with the token. A refused token signs the person out. */
export async function authFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const session = read();
  if (!session) return { ok: false, error: 'Please sign in again.' };
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${session.token}` },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (res.status === 401) {
      saveSession(null);
      return { ok: false, error: 'Please sign in again.' };
    }
    const data = (await res.json().catch(() => null)) as T | { error?: string } | null;
    if (!res.ok) return { ok: false, error: (data as { error?: string } | null)?.error ?? 'The server could not do that.' };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  }
}

export const adminFetch = authFetch;
