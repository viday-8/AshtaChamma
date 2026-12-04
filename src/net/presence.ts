import { useEffect, useState } from 'react';

/** Live player counts from the room server. Anonymous: only a per-tab id, a mode and a number. */
export type PresenceMode = 'local' | 'team-local' | 'online' | 'team-online';

export interface PresenceCounts {
  total: number;
  local: number;
  teamLocal: number;
  online: number;
  teamOnline: number;
}

const ID_KEY = 'chintapikkala.presence.id';
const BEAT_MS = 20_000;
const POLL_MS = 10_000;

function randomId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** One id per browser tab, so a tab's heartbeats replace each other. */
function presenceId(): string {
  try {
    const saved = sessionStorage.getItem(ID_KEY);
    if (saved) return saved;
    const id = randomId();
    sessionStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return randomId();
  }
}

function sendBeat(apiBase: string, mode: PresenceMode, players: number): void {
  void fetch(`${apiBase}/api/presence`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: presenceId(), mode, players }),
    keepalive: true,
  }).catch(() => {});
}

/** The counts right now, refreshed every few seconds. Null when the server cannot be reached. */
export function usePresenceCounts(apiBase: string): PresenceCounts | null {
  const [counts, setCounts] = useState<PresenceCounts | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${apiBase}/api/presence`);
        if (!res.ok) throw new Error('bad status');
        const body = (await res.json()) as PresenceCounts;
        if (!cancelled) setCounts(body);
      } catch {
        if (!cancelled) setCounts(null);
      }
    };
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [apiBase]);
  return counts;
}

/**
 * While this device is in a game or lobby, tell the server how many people it has in play. When
 * it stops (or the screen closes), it tells the server to stop counting.
 */
export function usePresenceBeat(apiBase: string | undefined, mode: PresenceMode, players: number, active: boolean): void {
  useEffect(() => {
    if (!apiBase || !active || players <= 0) return;
    const beat = () => sendBeat(apiBase, mode, players);
    beat();
    const timer = setInterval(beat, BEAT_MS);
    return () => {
      clearInterval(timer);
      sendBeat(apiBase, mode, 0);
    };
  }, [apiBase, mode, players, active]);
}
