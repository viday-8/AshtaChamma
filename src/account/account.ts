import { useEffect, useSyncExternalStore } from 'react';
import { authFetch, getSession, saveSession, useSession } from '../admin/session';
import { API_BASE } from '../net/apiBase';
import { AVATAR_MAX_CHARS, type Account, type AuthResult, type HistoryItem, type ProfilePatch } from '../net/accountTypes';
import { loadHistory, type HistoryEntry } from '../persist/store';
import { t } from '../i18n';
import { notify } from '../ui/toastBus';

/* ───────── The signed-in person's account, kept in memory while the app runs ───────── */

let account: Account | null = null;
/** When the account was last fetched in full from the server (the sign-in reply may not carry the progress). */
let fetchedAt = 0;
const listeners = new Set<() => void>();

function setAccount(next: Account | null): void {
  account = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getAccount(): Account | null {
  return account;
}

/** The signed-in person's account (loaded once after signing in), or null for a guest. */
export function useAccount(): Account | null {
  const session = useSession();
  const current = useSyncExternalStore(subscribe, getAccount);
  useEffect(() => {
    if (!session) {
      if (account) setAccount(null);
      return;
    }
    // Signed in: the level, XP and stats are fetched now (and again if what we hold is older than a minute).
    if (account && Date.now() - fetchedAt < 60_000) return;
    void refreshAccount();
  }, [session]);
  return session ? current : null;
}

/** Fetches the account again (after a game, so the XP it earned shows). */
export async function refreshAccount(): Promise<void> {
  if (!getSession()) return;
  const r = await authFetch<Account>('/api/me');
  if (r.ok) {
    fetchedAt = Date.now();
    setAccount(r.data);
  }
}

/** A name worth putting in a name box: the display name, once the player has chosen one. */
export function chosenDisplayName(a: Account | null): string {
  return a && a.displayName && a.displayName !== 'Player' ? a.displayName : '';
}

export async function saveProfile(patch: ProfilePatch): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await authFetch<Account>('/api/me/profile', { body: patch });
  if (!r.ok) return r;
  setAccount(r.data);
  return { ok: true };
}

export async function deleteMyAccount(): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await authFetch<{ ok: boolean }>('/api/me/delete', { body: {} });
  if (!r.ok) return r;
  if (!r.data.ok) return { ok: false, error: 'This account cannot be deleted here.' };
  saveSession(null);
  setAccount(null);
  notify(t('Your account was deleted.'), 'info');
  return { ok: true };
}

/* ───────── Username and password (players and the admin use the same form) ───────── */

type AuthOutcome = { ok: true; account: Account } | { ok: false; error: string };

async function authRequest(path: string, body: unknown): Promise<AuthOutcome> {
  try {
    const res = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => null)) as (AuthResult & { error?: string }) | null;
    if (!res.ok || !data?.token) return { ok: false, error: data?.error ?? 'Could not sign in. Please try again.' };
    setAccount(data.account);
    saveSession({ token: data.token, user: data.account.id, expiresAt: data.expiresAt, role: data.account.role });
    void refreshAccount(); // the sign-in reply is short: fetch the level and stats right away
    notify(t('Signed in as {name}.', { name: data.account.displayName }));
    return { ok: true, account: data.account };
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  }
}

export function signInWithPassword(username: string, password: string): Promise<AuthOutcome> {
  return authRequest('/api/auth/login', { username, password });
}

export function createAccount(input: { username: string; password: string; displayName: string; contactEmail: string }): Promise<AuthOutcome> {
  return authRequest('/api/auth/register', input);
}

/* ───────── Guest: the choice to use the game without signing in ───────── */

const GUEST_KEY = 'chintapikkala.guest';

export function chosenGuest(): boolean {
  try {
    return localStorage.getItem(GUEST_KEY) === '1';
  } catch {
    return false;
  }
}

export function chooseGuest(): void {
  try {
    localStorage.setItem(GUEST_KEY, '1');
  } catch {
    // Not saved: the question may come back next time. Nothing else is lost.
  }
}

/* ───────── Sign in with Google (email only) ───────── */

const FLOW_KEY = 'chintapikkala.google-flow';
let configCache: Promise<string | null> | null = null;

/** The Google client id, if the server has Google sign-in set up; otherwise null. */
export function googleClientId(): Promise<string | null> {
  configCache ??= fetch(`${API_BASE}/api/auth/config`)
    .then((r) => (r.ok ? (r.json() as Promise<{ googleClientId: string | null }>) : { googleClientId: null }))
    .then((c) => c.googleClientId)
    .catch(() => null);
  return configCache;
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Sends the person to Google, asking for the email only. They come back to the same address with a signed token. */
export async function startGoogle(mode: 'login' | 'link'): Promise<{ ok: false; error: string } | void> {
  const clientId = await googleClientId();
  if (!clientId) return { ok: false, error: 'Google sign-in is not set up yet.' };
  const state = randomToken();
  const nonce = randomToken();
  try {
    sessionStorage.setItem(FLOW_KEY, JSON.stringify({ state, nonce, mode, at: Date.now() }));
  } catch {
    return { ok: false, error: 'Your browser blocked sign-in. Allow site storage and try again.' };
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${window.location.origin}/`,
    response_type: 'id_token',
    scope: 'openid email', // the email only: no name, no picture
    state,
    nonce,
    prompt: 'select_account',
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

export interface GoogleReturn {
  idToken: string;
  nonce: string;
  mode: 'login' | 'link';
}

/** When Google sends the person back, picks the token out of the address, and clears it from the address bar. */
export function readGoogleReturn(): GoogleReturn | null {
  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  if (!hash.includes('id_token=')) return null;
  const params = new URLSearchParams(hash);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  let flow: { state: string; nonce: string; mode: 'login' | 'link'; at: number } | null = null;
  try {
    flow = JSON.parse(sessionStorage.getItem(FLOW_KEY) ?? 'null');
    sessionStorage.removeItem(FLOW_KEY);
  } catch {
    flow = null;
  }
  const idToken = params.get('id_token');
  // The state must be the one made for this sign-in, and recent: otherwise the return is ignored.
  if (!flow || !idToken || params.get('state') !== flow.state || Date.now() - flow.at > 15 * 60_000) return null;
  return { idToken, nonce: flow.nonce, mode: flow.mode };
}

export async function finishGoogle(ret: GoogleReturn): Promise<{ ok: true; mode: 'login' | 'link'; isNew: boolean } | { ok: false; error: string }> {
  try {
    if (ret.mode === 'link') {
      const r = await authFetch<Account>('/api/me/link-google', { body: { idToken: ret.idToken, nonce: ret.nonce } });
      if (!r.ok) return r;
      setAccount(r.data);
      notify(t('Google linked to your account.'));
      return { ok: true, mode: 'link', isNew: false };
    }
    const res = await fetch(`${API_BASE}/api/auth/google`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: ret.idToken, nonce: ret.nonce }),
    });
    const body = (await res.json().catch(() => null)) as (AuthResult & { error?: string }) | null;
    if (!res.ok || !body?.token) return { ok: false, error: body?.error ?? 'Google sign-in did not work. Please try again.' };
    setAccount(body.account);
    saveSession({ token: body.token, user: body.account.id, expiresAt: body.expiresAt, role: body.account.role });
    void refreshAccount();
    notify(body.account.googleEmail ? t('Signed in with Google as {email}.', { email: body.account.googleEmail }) : t('Signed in with Google.'));
    return { ok: true, mode: 'login', isNew: body.account.displayName === 'Player' };
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  }
}

/* ───────── Game history that follows the account ───────── */

/** Saves a finished game to the signed-in account (guests keep it on this device only). */
export function recordFinishedGame(entry: HistoryEntry): void {
  if (!getSession()) return;
  void authFetch('/api/me/history', { body: { items: [entry] } });
}

/** A finished game against bots: the signed-in player's XP (and win) counts towards their level. */
export async function recordPracticeGame(won: boolean, xp: number, kills = 0, deaths = 0): Promise<void> {
  if (!getSession()) return;
  await authFetch('/api/me/practice', { body: { won, xp, kills, deaths } });
}

/** Sends the history already on this device to the account, once per account, right after signing in. */
export async function syncLocalHistory(accountId: string): Promise<void> {
  const key = `chintapikkala.synced.${accountId}`;
  try {
    if (localStorage.getItem(key)) return;
    const items = loadHistory();
    if (items.length > 0) await authFetch('/api/me/history', { body: { items } });
    localStorage.setItem(key, '1');
  } catch {
    // Try again next time.
  }
}

export interface DailyChallenges {
  day: string;
  /** Days in a row the player has opened the game. */
  streak?: number;
  resetsAt: number;
  items: { id: string; title: string; progress: number; target: number; coins: number; done: boolean }[];
}

/** Today's three challenges and how far the player is. */
export async function fetchDaily(): Promise<DailyChallenges | null> {
  if (!getSession()) return null;
  const r = await authFetch<DailyChallenges>('/api/me/daily');
  return r.ok ? r.data : null;
}

/** Once a day, when a signed-in player opens the game: counts the day in their login streak and says what it paid. */
export async function claimLoginStreak(): Promise<{ streak: number; coins: number } | null> {
  if (!getSession()) return null;
  const today = new Date().toDateString();
  try {
    if (localStorage.getItem('chintapikkala.streak.day') === today) return null;
  } catch { /* try anyway */ }
  const r = await authFetch<{ streak: number; claimedNow: boolean; coins: number }>('/api/me/streak', { body: {} });
  if (!r.ok) return null;
  try { localStorage.setItem('chintapikkala.streak.day', today); } catch { /* it may ask again */ }
  return r.data.claimedNow ? { streak: r.data.streak, coins: r.data.coins } : null;
}

export async function fetchAccountHistory(): Promise<HistoryItem[] | null> {
  const r = await authFetch<HistoryItem[]>('/api/me/history');
  return r.ok ? r.data : null;
}

/* ───────── The profile picture: made small in the browser before it is sent ───────── */

/** Crops the middle square of a picture and shrinks it to a small JPEG that fits the server's limit. */
export async function pictureToAvatar(file: File, size = 160): Promise<string | null> {
  if (!file.type.startsWith('image/')) return null;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const side = Math.min(bitmap.width, bitmap.height);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    const url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= AVATAR_MAX_CHARS) return url;
  }
  return null;
}
