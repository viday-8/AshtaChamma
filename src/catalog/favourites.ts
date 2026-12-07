import { useEffect, useSyncExternalStore } from 'react';
import { authFetch, useSession } from '../admin/session';
import { FAVOURITE_MAX, NO_FAVOURITES, type CatalogKind, type Favourites } from '../net/catalogTypes';

/**
 * A signed-in player's favourite emojis, phrases and voice clips (up to FAVOURITE_MAX of each). They are kept on the
 * account, so they follow the player to any device. Guests have none.
 */
let favs: Favourites = { ...NO_FAVOURITES };
let owner: string | null = null;
const listeners = new Set<() => void>();

function set(next: Favourites): void {
  favs = next;
  listeners.forEach((l) => l());
}

export function getFavourites(): Favourites {
  return favs;
}

/** Pure: the list after tapping the star on an item. `null` means the list is full and the item is not in it. */
export function toggled(list: readonly string[], id: string): string[] | null {
  if (list.includes(id)) return list.filter((x) => x !== id);
  if (list.length >= FAVOURITE_MAX) return null;
  return [...list, id];
}

/** Loads the favourites of whoever is signed in (and clears them for a guest). */
export async function loadFavourites(account: string | null): Promise<void> {
  owner = account;
  if (import.meta.env.MODE === 'test') return;
  if (!account) {
    set({ ...NO_FAVOURITES });
    return;
  }
  const res = await authFetch<Favourites>('/api/me/favourites');
  if (owner === account && res.ok) set({ ...NO_FAVOURITES, ...res.data });
}

/** Stars or unstars an item. Shows at once, saves in the background, and puts it back if saving fails. */
export async function toggleFavourite(kind: CatalogKind, id: string): Promise<'full' | 'ok' | 'failed'> {
  const next = toggled(favs[kind], id);
  if (!next) return 'full';
  const before = favs;
  set({ ...favs, [kind]: next });
  const res = await authFetch<Favourites>('/api/me/favourites', { body: { kind, ids: next } });
  if (!res.ok) {
    set(before);
    return 'failed';
  }
  return 'ok';
}

/** Test use: set the favourites directly. */
export function setFavourites(next: Favourites): void {
  set(next);
}

/** Reads the favourites (and whether anyone is signed in). It does not fetch: see useLoadFavourites. */
export function useFavourites(): { favs: Favourites; signedIn: boolean } {
  const session = useSession();
  const current = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => favs,
  );
  return { favs: current, signedIn: !!session };
}

/**
 * Fetches the favourites of whoever is signed in. Used once, by the reactions button (and again each time its panels
 * open), never by every item: the stars only read the list.
 */
export function useLoadFavourites(refreshWhen: boolean): void {
  const session = useSession();
  const account = session ? session.user : null;
  useEffect(() => {
    void loadFavourites(account);
  }, [account]);
  useEffect(() => {
    if (refreshWhen && account) void loadFavourites(account);
  }, [refreshWhen, account]);
}
