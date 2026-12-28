import { useEffect, useState } from 'react';
import { Avatar } from '../account/AccountScreens';
import { fetchProfile } from '../account/friends';
import { XpRing } from './LevelBar';

interface Look { avatar: string | null; xp: number }
const cache = new Map<string, Look>();
const pending = new Set<string>();

/**
 * A signed-in player's picture at their seat: the profile picture (or their first letter), a ring for how far they are through
 * their level, and the level number in the level's own colour. Guests and bots have none, so this draws nothing for them.
 */
export function SeatPicture({ username, name, mine, size = 30 }: { username?: string; name: string; mine?: Look | null; size?: number }) {
  const [look, setLook] = useState<Look | null>(() => (username ? cache.get(username) ?? null : null));
  useEffect(() => {
    if (mine || !username) return;
    const known = cache.get(username);
    if (known) { setLook(known); return; }
    if (pending.has(username)) return;
    pending.add(username);
    let alive = true;
    void fetchProfile(username).then((p) => {
      pending.delete(username);
      if (!p) return;
      const next = { avatar: p.avatar ?? null, xp: p.xp ?? 0 };
      cache.set(username, next);
      if (alive) setLook(next);
    });
    return () => { alive = false; };
  }, [username, mine]);
  const shown = mine ?? look;
  if (!shown) return null;
  return (
    <span className="seat-picture" aria-hidden="true">
      <XpRing xp={shown.xp} level><Avatar src={shown.avatar} name={name} size={size} /></XpRing>
    </span>
  );
}
