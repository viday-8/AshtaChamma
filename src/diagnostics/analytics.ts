import { getSession } from '../admin/session';
import { API_BASE } from '../net/apiBase';
import type { AppEvent, EventType, EventValue } from '../net/telemetryTypes';

/**
 * Usage counts for the admin dashboard: a visit started, a game started or finished, time spent in a
 * game, a screen opened, an error. No names, chat or game details are ever sent. For a signed-in player
 * the login token goes along, so the server can count that player's own play time (the app never says
 * who it is: the server works it out from the token). Turn it off in Settings → "Share anonymous usage".
 * Sending never gets in the way of the game: it is quiet and gives up silently if the server cannot be reached.
 */
const VISITOR_KEY = 'chintapikkala.visitor';
const SESSION_KEY = 'chintapikkala.session';

let enabled = true;
let queue: AppEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

export function setAnalyticsEnabled(on: boolean): void {
  enabled = on;
  if (!on) queue = [];
}

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function stored(storage: Storage | undefined, key: string): string {
  try {
    const existing = storage?.getItem(key);
    if (existing) return existing;
    const fresh = randomId();
    storage?.setItem(key, fresh);
    return fresh;
  } catch {
    return randomId();
  }
}

export function visitorId(): string {
  return stored(typeof localStorage === 'undefined' ? undefined : localStorage, VISITOR_KEY);
}

export function sessionId(): string {
  return stored(typeof sessionStorage === 'undefined' ? undefined : sessionStorage, SESSION_KEY);
}

export function deviceKind(width: number = typeof window === 'undefined' ? 1280 : window.innerWidth): 'phone' | 'tablet' | 'desktop' {
  if (width < 600) return 'phone';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

function canSend(): boolean {
  // Tests send nothing. The owner's events are sent too: the server leaves them out of the visitor numbers
  // and keeps only their games and play time.
  return enabled && import.meta.env.MODE !== 'test';
}

/** The request headers: the login token too, when someone (a player or the owner) is signed in. */
export function signedInHeaders(): Record<string, string> {
  const who = getSession();
  return who ? { 'content-type': 'application/json', authorization: `Bearer ${who.token}` } : { 'content-type': 'application/json' };
}

function flush(): void {
  timer = null;
  if (!canSend() || queue.length === 0) {
    queue = [];
    return;
  }
  const batch = queue.splice(0, 20);
  try {
    void fetch(`${API_BASE}/api/events`, {
      method: 'POST',
      headers: signedInHeaders(),
      body: JSON.stringify(batch),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never let counting break the game.
  }
  if (queue.length > 0) timer = setTimeout(flush, 1500);
}

/** Records one thing that happened. Sent in small batches a moment later. */
export function track(type: EventType, data: Record<string, EventValue> = {}): void {
  if (!canSend()) return;
  queue.push({ type, visitor: visitorId(), session: sessionId(), data: { signedIn: getSession() !== null, ...data } });
  if (queue.length > 200) queue = queue.slice(-100);
  if (!timer) timer = setTimeout(flush, 1500);
}

const COUNTED_KEY = 'chintapikkala.visit-counted';

/** Counts this visit once per tab: a refresh of the page is the same visit, not a new one. */
export function startSession(info: { lang: string; palette: string }): void {
  if (started) return;
  started = true;
  try {
    if (sessionStorage.getItem(COUNTED_KEY) === '1') return;
    sessionStorage.setItem(COUNTED_KEY, '1');
  } catch {
    // No storage: count it once per page load, which is the best that can be done.
  }
  track('session_start', {
    device: deviceKind(),
    lang: info.lang,
    palette: info.palette,
    viewport: typeof window === 'undefined' ? '' : `${window.innerWidth}x${window.innerHeight}`,
  });
}

/**
 * Counts the time spent in a game, while the page is showing (a hidden tab or a sleeping phone does not count),
 * and reports it every 30 seconds and when the game is left. Returns the function that stops it.
 */
export function startPlayTimer(): () => void {
  if (typeof document === 'undefined') return () => {};
  let last = Date.now();
  let pending = 0;
  const tick = () => {
    const now = Date.now();
    const dt = Math.min(now - last, 15_000);
    last = now;
    if (!document.hidden) pending += dt;
  };
  const send = () => {
    tick();
    const seconds = Math.round(pending / 1000);
    if (seconds >= 1) {
      pending -= seconds * 1000;
      track('play_time', { seconds });
    }
  };
  const every = setInterval(() => {
    tick();
    if (pending >= 30_000) send();
  }, 5000);
  const leaving = () => {
    send();
    flush();
  };
  window.addEventListener('pagehide', leaving);
  return () => {
    clearInterval(every);
    window.removeEventListener('pagehide', leaving);
    send();
  };
}
