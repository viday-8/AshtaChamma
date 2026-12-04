import type { CreateRoomResponse } from '../../src/net/protocol';
import type { RoomCreateRequest } from './roomCore';

export { GameRoom } from './GameRoom';
export { Presence } from './presence';

interface Env {
  GAME_ROOM: DurableObjectNamespace;
  PRESENCE: DurableObjectNamespace;
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alike characters
const ROOM_PATH = /^\/api\/rooms\/([A-Z2-9]{6})\/ws$/;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...CORS },
  });
}

function newRoomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/**
 * Reads the room the player set up. Standard: 2 to 4 players, all human. Team Up: 2 to 8 players
 * in a team layout (the layout is checked again in RoomCore).
 */
function parseOnline(body: unknown): RoomCreateRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.mode === 'standard') {
    const players = Number(b.players);
    if (![2, 3, 4].includes(players)) return null;
    return { totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false, roomId: '', lobby: { players, teamSize: 1, teamMode: false } };
  }
  if (b.mode === 'team') {
    const players = Number(b.players);
    const teamSize = Number(b.teamSize);
    if (!Number.isInteger(players) || !Number.isInteger(teamSize)) return null;
    return { totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false, roomId: '', lobby: { players, teamSize, teamMode: true } };
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (url.pathname === '/api/presence' && (request.method === 'GET' || request.method === 'POST')) {
      const stub = env.PRESENCE.get(env.PRESENCE.idFromName('global'));
      if (request.method === 'GET') {
        const res = await stub.fetch('https://presence/counts');
        return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', ...CORS } });
      }
      const res = await stub.fetch('https://presence/beat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: await request.text(),
      });
      return new Response(null, { status: res.status, headers: CORS });
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Send the room settings as JSON.' }, 400);
      }
      const setup = parseOnline(body);
      if (!setup) return json({ error: 'Those room settings are not valid.' }, 400);

      const roomId = newRoomCode();
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomId));
      const create: RoomCreateRequest = { ...setup, roomId };
      let res: Response;
      try {
        res = await stub.fetch('https://room/create', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(create),
        });
      } catch (e) {
        // Report the failure as a readable JSON reply (with CORS headers), not a bare network error.
        console.error('Room create failed', e);
        return json({ error: 'The room server failed to create the room. Try again in a moment.' }, 500);
      }
      if (!res.ok) {
        const detail = (await res.json().catch(() => null)) as { error?: string } | null;
        return json({ error: detail?.error ?? 'Could not create the room.' }, res.status);
      }
      const out: CreateRoomResponse = { roomId };
      return json(out, 201);
    }

    const match = url.pathname.match(ROOM_PATH);
    if (match) {
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(match[1]));
      return stub.fetch(new Request('https://room/ws', request));
    }

    return json({ error: 'Not found.' }, 404);
  },
};
