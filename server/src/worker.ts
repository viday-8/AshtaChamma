import { validateSetup, type SetupRequest, type SeatCount, type BotLevel } from '../../src/game/playerConfig';
import type { CreateRoomResponse } from '../../src/net/protocol';
import type { RoomCreateRequest } from './roomCore';

export { GameRoom } from './GameRoom';

interface Env {
  GAME_ROOM: DurableObjectNamespace;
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

function parseSetup(body: unknown): SetupRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Partial<SetupRequest>;
  const req: SetupRequest = {
    totalSeats: Number(b.totalSeats) as SeatCount,
    humanCount: Number(b.humanCount),
    names: Array.isArray(b.names) ? b.names.slice(0, 4).map((n) => String(n).slice(0, 20)) : [],
    botLevel: (b.botLevel ?? 'normal') as BotLevel,
    teamMode: Boolean(b.teamMode),
  };
  return validateSetup(req).length === 0 ? req : null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Send the room settings as JSON.' }, 400);
      }
      const setup = parseSetup(body);
      if (!setup) return json({ error: 'Those room settings are not valid.' }, 400);

      const roomId = newRoomCode();
      const stub = env.GAME_ROOM.get(env.GAME_ROOM.idFromName(roomId));
      const create: RoomCreateRequest = { ...setup, roomId };
      const res = await stub.fetch('https://room/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(create),
      });
      if (!res.ok) return json({ error: 'Could not create the room.' }, 500);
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
