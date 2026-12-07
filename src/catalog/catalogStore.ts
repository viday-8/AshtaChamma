import { useSyncExternalStore } from 'react';
import { API_BASE } from '../net/apiBase';
import { builtinItems, DEFAULT_EVENT_AUDIO, type CatalogItem, type CatalogKind, type EventAudioMap } from '../net/catalogTypes';

/**
 * The emojis, phrases and voice clips players can send. It starts as the built-in list, so the game works with no
 * server; when the server answers, the admin's list (his additions, and what he took out) replaces it.
 */
let items: CatalogItem[] = builtinItems();
let eventAudio: EventAudioMap = { ...DEFAULT_EVENT_AUDIO };
let loadedAt = 0;
const listeners = new Set<() => void>();

function set(next: CatalogItem[]): void {
  items = next;
  listeners.forEach((l) => l());
}

export function getCatalog(): CatalogItem[] {
  return items;
}

export function getEventAudio(): EventAudioMap { return eventAudio; }

export function useCatalog(): CatalogItem[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => items,
  );
}

export function itemsOf(list: CatalogItem[], kind: CatalogKind): CatalogItem[] {
  return list.filter((i) => i.kind === kind && i.enabled && !i.eventAssigned);
}

export function customClipUrl(id: string): string {
  return `${API_BASE}/api/clips/${id}`;
}

/** Fetches the current list (at most every 20 seconds, unless forced). A failure keeps what is already shown. */
export async function loadCatalog(force = false): Promise<void> {
  if (typeof fetch === 'undefined' || import.meta.env.MODE === 'test') return;
  if (!force && Date.now() - loadedAt < 20_000) return;
  loadedAt = Date.now();
  try {
    const res = await fetch(`${API_BASE}/api/catalog`);
    if (!res.ok) return;
    const data = (await res.json()) as { items?: CatalogItem[]; eventAudio?: EventAudioMap };
    if (Array.isArray(data.items)) { eventAudio = data.eventAudio ?? {}; set(data.items); }
  } catch {
    // Offline: the built-in list stays.
  }
}

/** Test and admin use: replace the list directly. */
export function setCatalog(next: CatalogItem[], nextEventAudio?: EventAudioMap): void {
  if (nextEventAudio) eventAudio = nextEventAudio;
  set(next);
}
