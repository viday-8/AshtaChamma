import { useSyncExternalStore } from 'react';
import type { CatalogKind } from '../net/catalogTypes';

/**
 * How often this player has sent each emoji, phrase and voice clip, kept on this device. The reactions panel shows
 * the most used ones at the bottom, ready to tap. It is only a counter: nothing is sent anywhere.
 */
const KEY = 'chintapikkala.rxuse';
export const MOST_USED_SHOWN = 5;

type Counts = Record<CatalogKind, Record<string, number>>;
const EMPTY: Counts = { emoji: {}, phrase: {}, voice: {} };

let counts: Counts | null = null;
const listeners = new Set<() => void>();

function load(): Counts {
  if (counts) return counts;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Counts> | null;
    counts = { emoji: { ...raw?.emoji }, phrase: { ...raw?.phrase }, voice: { ...raw?.voice } };
  } catch {
    counts = { emoji: {}, phrase: {}, voice: {} };
  }
  return counts;
}

/** Counts one use. */
export function recordUse(kind: CatalogKind, id: string): void {
  const now = load();
  counts = { ...now, [kind]: { ...now[kind], [id]: (now[kind][id] ?? 0) + 1 } };
  try { localStorage.setItem(KEY, JSON.stringify(counts)); } catch { /* not saved: the counts still work until the page closes */ }
  snapshotCache = null;
  listeners.forEach((l) => l());
}

/** Pure: the ids used most, most first (ties: the one listed first). Only ids that are still available. */
export function topUsed(used: Record<string, number>, available: readonly string[], n = MOST_USED_SHOWN): string[] {
  return available
    .map((id, order) => ({ id, order, n: used[id] ?? 0 }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.order - b.order)
    .slice(0, n)
    .map((x) => x.id);
}

let snapshotCache: Counts | null = null;
export function useUsage(): Counts {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => (snapshotCache ??= load()),
    () => EMPTY,
  );
}

/** Test use. */
export function resetUsage(): void {
  counts = { emoji: {}, phrase: {}, voice: {} };
  snapshotCache = null;
  try { localStorage.removeItem(KEY); } catch { /* nothing to remove */ }
  listeners.forEach((l) => l());
}
