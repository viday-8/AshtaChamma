import { useCallback, useEffect, useSyncExternalStore } from 'react';

/**
 * Only one menu is open at a time: opening one closes the others (the account menu, the burger menu, ...).
 * Each menu has an id; the store remembers which id is open.
 */
let openId: string | null = null;
const listeners = new Set<() => void>();

function set(id: string | null): void {
  if (openId === id) return;
  openId = id;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** [isOpen, setOpen] for the menu with this id. Opening it closes any other menu. */
export function useExclusiveMenu(id: string): [boolean, (open: boolean) => void] {
  const current = useSyncExternalStore(subscribe, () => openId);
  // A menu that goes away (the screen changes) does not stay "open" for next time.
  useEffect(
    () => () => {
      if (openId === id) set(null);
    },
    [id],
  );
  const setOpen = useCallback(
    (open: boolean) => {
      if (open) set(id);
      else if (openId === id) set(null);
    },
    [id],
  );
  return [current === id, setOpen];
}

/** For tests: close everything. */
export function closeAllMenus(): void {
  set(null);
}
