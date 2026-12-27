import { useSyncExternalStore } from 'react';
import { API_BASE } from './apiBase';

/** Whether the admin switched on an XP boost (double XP), and until when. */
export interface XpBoost {
  multiplier: number;
  until: number;
}
const NONE: XpBoost = { multiplier: 1, until: 0 };
let current: XpBoost = NONE;
let loadedAt = 0;
const listeners = new Set<() => void>();

export function setXpBoost(next: XpBoost): void {
  current = next.multiplier > 1 && next.until > Date.now() ? next : NONE;
  for (const l of listeners) l();
}

/** Asks the server (at most once a minute unless forced). */
export async function loadXpBoost(force = false): Promise<void> {
  if (!force && Date.now() - loadedAt < 60_000) return;
  loadedAt = Date.now();
  try {
    const r = await fetch(`${API_BASE}/api/boost`);
    if (!r.ok) return;
    const d = (await r.json()) as Partial<XpBoost>;
    setXpBoost({ multiplier: Number(d.multiplier) || 1, until: Number(d.until) || 0 });
  } catch {
    // No boost shown when the server cannot be reached.
  }
}

/** The boost now: multiplier 1 when there is none (it also ends by itself when the time is up). */
export function useXpBoost(): XpBoost {
  const snap = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => current);
  return snap.until > Date.now() ? snap : NONE;
}
