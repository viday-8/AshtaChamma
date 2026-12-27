import { useSyncExternalStore } from 'react';
import { API_BASE } from './apiBase';

/** An announcement from the admin. `id` changes with each new message. */
export interface Broadcast {
  id: string;
  text: string;
  until: number;
}
let current: Broadcast | null = null;
let loadedAt = 0;
const listeners = new Set<() => void>();
const DISMISSED = 'chintapikkala.broadcast.dismissed';

export function setBroadcast(next: Broadcast | null): void {
  current = next && next.text && next.until > Date.now() ? next : null;
  for (const l of listeners) l();
}

export async function loadBroadcast(force = false): Promise<void> {
  if (!force && Date.now() - loadedAt < 60_000) return;
  loadedAt = Date.now();
  try {
    const r = await fetch(`${API_BASE}/api/broadcast`);
    if (!r.ok) return;
    const d = (await r.json()) as Partial<Broadcast> | null;
    setBroadcast(d && typeof d.text === 'string' ? { id: String(d.id ?? ''), text: d.text, until: Number(d.until) || 0 } : null);
  } catch {
    // Nothing shown when the server cannot be reached.
  }
}

export function useBroadcast(): Broadcast | null {
  const snap = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => current);
  return snap && snap.until > Date.now() ? snap : null;
}

export const isDismissed = (id: string): boolean => { try { return localStorage.getItem(DISMISSED) === id; } catch { return false; } };
export function dismissBroadcast(id: string): void {
  try { localStorage.setItem(DISMISSED, id); } catch { /* it may show again */ }
  for (const l of listeners) l();
}
