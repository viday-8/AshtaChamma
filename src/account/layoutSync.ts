import { useEffect } from 'react';
import { authFetch, getSession, useSession } from '../admin/session';
import { loadSettings, saveLayouts, type Settings } from '../persist/store';

/**
 * A signed-in player's game layouts are kept on their account (like favourites), so the same phone, tablet and
 * desktop layouts follow them to any device. The settings store on the device is the working copy: it is what
 * the game reads, and it keeps working offline and for guests.
 */
type Layouts = NonNullable<Settings['layouts']>;

const isEmpty = (l: Layouts | undefined): boolean => !l || (Object.keys(l.custom ?? {}).length === 0 && Object.keys(l.choice ?? {}).length === 0);
const enabled = () => import.meta.env.MODE !== 'test';

let timer: ReturnType<typeof setTimeout> | undefined;

/** Sends the layouts on this device to the account, a moment after the last change. Does nothing for a guest. */
export function scheduleLayoutPush(): void {
  if (!enabled() || !getSession()) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const layouts = loadSettings().layouts;
    if (layouts) void authFetch('/api/me/layouts', { body: { layouts } });
  }, 800);
}

/**
 * Brings the account's layouts to this device. If the account has none yet, the ones on this device are
 * uploaded instead. Returns true when this device's layouts changed.
 */
export async function pullLayouts(): Promise<boolean> {
  if (!enabled() || !getSession()) return false;
  const res = await authFetch<Layouts>('/api/me/layouts');
  if (!res.ok) return false;
  if (isEmpty(res.data)) {
    const mine = loadSettings().layouts;
    if (!isEmpty(mine)) await authFetch('/api/me/layouts', { body: { layouts: mine } });
    return false;
  }
  const same = JSON.stringify(res.data) === JSON.stringify(loadSettings().layouts ?? {});
  if (!same) saveLayouts(res.data);
  return !same;
}

/** Pulls the signed-in player's layouts when the screen opens (and after signing in), then calls `onChanged` if they differed. */
export function useLayoutSync(onChanged: () => void): void {
  const session = useSession();
  const account = session ? session.user : null;
  useEffect(() => {
    if (!account) return;
    let live = true;
    void pullLayouts().then((changed) => {
      if (live && changed) onChanged();
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
}
