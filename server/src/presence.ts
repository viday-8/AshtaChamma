/**
 * Live player counts. Each game or lobby on a device sends a heartbeat with how many people it
 * has in play. A heartbeat that stops counts for nothing after HEARTBEAT_TTL_MS. No names are
 * stored: only an anonymous id per browser tab, the mode, and a number.
 */
export const PRESENCE_MODES = ['local', 'team-local', 'online', 'team-online'] as const;
export type PresenceMode = (typeof PRESENCE_MODES)[number];

export interface PresenceCounts {
  total: number;
  local: number;
  teamLocal: number;
  online: number;
  teamOnline: number;
}

interface Beat {
  mode: PresenceMode;
  players: number;
  at: number;
}

const HEARTBEAT_TTL_MS = 60_000;
const BEATS_KEY = 'beats';
const MAX_PLAYERS = 8;

export function countBeats(beats: Record<string, Beat>, now: number): PresenceCounts {
  const counts: PresenceCounts = { total: 0, local: 0, teamLocal: 0, online: 0, teamOnline: 0 };
  for (const beat of Object.values(beats)) {
    if (now - beat.at > HEARTBEAT_TTL_MS) continue;
    counts.total += beat.players;
    if (beat.mode === 'local') counts.local += beat.players;
    if (beat.mode === 'team-local') counts.teamLocal += beat.players;
    if (beat.mode === 'online') counts.online += beat.players;
    if (beat.mode === 'team-online') counts.teamOnline += beat.players;
  }
  return counts;
}

/** One Durable Object holds every heartbeat (a small, shared, global count). */
export class Presence {
  constructor(private readonly ctx: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const now = Date.now();
    const beats = (await this.ctx.storage.get<Record<string, Beat>>(BEATS_KEY)) ?? {};

    for (const id of Object.keys(beats)) {
      if (now - beats[id].at > HEARTBEAT_TTL_MS) delete beats[id];
    }

    if (url.pathname === '/beat' && request.method === 'POST') {
      let body: { id?: unknown; mode?: unknown; players?: unknown };
      try {
        body = (await request.json()) as typeof body;
      } catch {
        return new Response('Bad heartbeat.', { status: 400 });
      }
      const id = typeof body.id === 'string' ? body.id.slice(0, 64) : '';
      const mode = PRESENCE_MODES.find((m) => m === body.mode);
      const players = Number(body.players);
      if (!id || !mode || !Number.isInteger(players) || players < 0 || players > MAX_PLAYERS) {
        return new Response('Bad heartbeat.', { status: 400 });
      }
      if (players === 0) delete beats[id];
      else beats[id] = { mode, players, at: now };
      await this.ctx.storage.put(BEATS_KEY, beats);
      return new Response(null, { status: 204 });
    }

    if (url.pathname === '/counts' && request.method === 'GET') {
      await this.ctx.storage.put(BEATS_KEY, beats);
      return new Response(JSON.stringify(countBeats(beats, now)), { headers: { 'content-type': 'application/json' } });
    }

    return new Response('Not found.', { status: 404 });
  }
}
