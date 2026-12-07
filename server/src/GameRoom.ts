import { RoomCore, type RoomCreateRequest, type RoomData } from './roomCore';
import type { ClientMessage, ServerMessage } from '../../src/net/protocol';
import { BUILTIN_ALLOWED, isReaction, type AllowedReactions } from '../../src/game/reactions';
import { cleanChatText } from '../../src/net/chat';

/** Rooms with no activity for this long are deleted (PRD 11.5). */
const IDLE_MS = 24 * 60 * 60 * 1000;
/** Bots play instantly. */
const BOT_DELAY_MS = 0;
const STORAGE_KEY = 'room';
/** Minimum time between chat messages from one player (ms). */
const CHAT_MIN_GAP_MS = 400;
/** Minimum time between reactions from one player (ms). Stops spamming. */
const REACT_MIN_GAP_MS = 700;

interface Env {
  GAME_ROOM: DurableObjectNamespace;
  /** The list of emojis, phrases and clips the admin manages (reactions are checked against it). */
  CATALOG?: DurableObjectNamespace;
}

/** How long the room keeps the admin's list before asking again (ms). */
const ALLOWED_TTL_MS = 30_000;

/**
 * Durable Object: one instance per room. It keeps the room's state, accepts
 * WebSocket connections, and broadcasts state. All rule checks happen in RoomCore.
 */
export class GameRoom {
  private room: RoomCore | null = null;
  private sessions = new Map<WebSocket, string | undefined>();
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  /** When each connection last sent a chat message (for the short gap). */
  private chatAt = new WeakMap<WebSocket, number>();
  /** When each connection last sent a reaction (for the short gap). */
  private reactAt = new WeakMap<WebSocket, number>();
  private reactionId = 0;

  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: Env,
  ) {}

  private allowedCache: { at: number; value: AllowedReactions } | null = null;

  /** The emojis, phrases and clips players may send right now. The built-in list if the admin's list cannot be read. */
  private async allowedReactions(): Promise<AllowedReactions> {
    const now = Date.now();
    if (this.allowedCache && now - this.allowedCache.at < ALLOWED_TTL_MS) return this.allowedCache.value;
    let value = BUILTIN_ALLOWED;
    try {
      if (this.env.CATALOG) {
        const res = await this.env.CATALOG.get(this.env.CATALOG.idFromName('global')).fetch('https://catalog/rpc', { method: 'POST', body: JSON.stringify({ op: 'allowed' }) });
        if (res.ok) value = (await res.json()) as AllowedReactions;
      }
    } catch {
      // Keep the built-in list.
    }
    this.allowedCache = { at: now, value };
    return value;
  }

  private async load(): Promise<RoomCore | null> {
    if (!this.room) {
      const data = await this.ctx.storage.get<RoomData>(STORAGE_KEY);
      if (data) this.room = RoomCore.fromData(data);
    }
    return this.room;
  }

  private async save(): Promise<void> {
    if (!this.room) return;
    await this.ctx.storage.put(STORAGE_KEY, this.room.snapshot());
    await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/create' && request.method === 'POST') {
      if (this.room || (await this.load())) {
        return json({ error: 'Room already exists.' }, 409);
      }
      try {
        const body = (await request.json()) as RoomCreateRequest;
        this.room = RoomCore.create(body);
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : 'Bad room settings.' }, 400);
      }
      await this.save();
      return json({ roomId: this.room.roomId() }, 200);
    }

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected a WebSocket upgrade.', { status: 426 });
      }
      if (!(await this.load())) return json({ error: 'Room not found.' }, 404);

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      server.accept();
      this.sessions.set(server, undefined);

      server.addEventListener('message', (event) => {
        void this.onMessage(server, String(event.data));
      });
      const left = () => {
        this.sessions.delete(server);
        void this.afterLeave();
      };
      server.addEventListener('close', left);
      server.addEventListener('error', left);

      return new Response(null, { status: 101, webSocket: client });
    }

    return json({ error: 'Not found.' }, 404);
  }

  private async onMessage(ws: WebSocket, raw: string): Promise<void> {
    const room = await this.load();
    if (!room) {
      this.send(ws, { type: 'error', message: 'Room not found.' });
      return;
    }

    let message: ClientMessage;
    try {
      message = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(ws, { type: 'error', message: 'Could not read that message.' });
      return;
    }

    if (message.type === 'join') {
      const joined = room.join(message.token, message.name);
      if (!joined.ok) {
        this.send(ws, { type: 'error', message: joined.error });
        return;
      }
      this.sessions.set(ws, joined.token);
      await this.save();
      this.send(ws, { type: 'welcome', roomId: room.roomId(), seat: joined.seat, token: joined.token });
      this.broadcast();
      this.ensureBotTurn();
      return;
    }

    if (message.type === 'react') {
      const who = room.senderFor(this.sessions.get(ws));
      if (!who) {
        this.send(ws, { type: 'error', message: 'Join the room before reacting.' });
        return;
      }
      const seatCount = room.state().config.seats.length;
      if (!isReaction(message.reaction, seatCount, await this.allowedReactions())) return;
      // An attack must aim at another player, not at yourself.
      if (message.reaction.kind === 'attack' && message.reaction.target === who.seat) return;
      const now = Date.now();
      if (now - (this.reactAt.get(ws) ?? 0) < REACT_MIN_GAP_MS) return;
      this.reactAt.set(ws, now);
      this.reactionId += 1;
      // Sent to every joined player. Nothing is stored.
      const event: ServerMessage = { type: 'reaction', id: this.reactionId, seat: who.seat, name: who.name, reaction: message.reaction };
      for (const [socket, token] of this.sessions) {
        if (token !== undefined) this.send(socket, event);
      }
      return;
    }

    if (message.type === 'rematch') {
      const voted = room.voteRematch(this.sessions.get(ws), this.connectedTokens());
      if (!voted.ok) {
        this.send(ws, { type: 'error', message: voted.error });
        return;
      }
      await this.save();
      this.broadcast();
      if (voted.restarted) this.ensureBotTurn();
      return;
    }

    if (message.type === 'start') {
      const started = room.startGame(this.sessions.get(ws));
      if (!started.ok) {
        this.send(ws, { type: 'error', message: started.error });
        return;
      }
      await this.save();
      this.broadcast();
      this.ensureBotTurn();
      return;
    }

    if (message.type === 'move') {
      const moved = room.moveInLobby(this.sessions.get(ws), message.player, message.toSlot);
      if (!moved.ok) {
        this.send(ws, { type: 'error', message: moved.error });
        return;
      }
      await this.save();
      this.broadcast();
      return;
    }

    if (message.type === 'chat') {
      const who = room.senderFor(this.sessions.get(ws));
      if (!who) {
        this.send(ws, { type: 'error', message: 'Join the room before chatting.' });
        return;
      }
      const text = cleanChatText(String(message.text ?? ''));
      if (!text) return;
      const now = Date.now();
      if (now - (this.chatAt.get(ws) ?? 0) < CHAT_MIN_GAP_MS) {
        this.send(ws, { type: 'error', message: 'Wait a moment before sending another message.' });
        return;
      }
      this.chatAt.set(ws, now);
      // Relayed to every joined player. Nothing is saved.
      const event: ServerMessage = { type: 'chat', seat: who.seat, name: who.name, text };
      for (const [socket, token] of this.sessions) {
        if (token !== undefined) this.send(socket, event);
      }
      return;
    }

    if (message.type === 'action') {
      const token = this.sessions.get(ws);
      const result = room.actionFor(token, message.expectedVersion, message.action);
      if (!result.ok) {
        this.send(ws, { type: 'error', message: result.error });
        return;
      }
      await this.save();
      this.broadcast();
      this.ensureBotTurn();
    }
  }

  private connectedTokens(): string[] {
    return [...this.sessions.values()].filter((t): t is string => t !== undefined);
  }

  /** Someone left: if the players who stayed have all voted for a rematch, it starts now. */
  private async afterLeave(): Promise<void> {
    const room = await this.load();
    if (!room) return;
    if (room.rematchAfterLeave(this.connectedTokens())) {
      await this.save();
      this.ensureBotTurn();
    }
    this.broadcast();
  }

  private ensureBotTurn(): void {
    if (this.botTimer || !this.room?.needsBotStep()) return;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      void this.runBotStep();
    }, BOT_DELAY_MS);
  }

  private async runBotStep(): Promise<void> {
    const room = await this.load();
    if (!room || !room.botStep()) return;
    await this.save();
    this.broadcast();
    this.ensureBotTurn();
  }

  private broadcast(): void {
    const room = this.room;
    if (!room) return;
    const message: ServerMessage = {
      type: 'state',
      state: room.state(),
      claimedSeats: room.claimedSeats(),
      waitingFor: room.waitingFor(),
      lobby: room.lobbyView() ?? undefined,
      rematch: room.rematchView(this.connectedTokens()) ?? undefined,
      serverNow: Date.now(),
    };
    for (const ws of this.sessions.keys()) this.send(ws, message);
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      this.sessions.delete(ws);
    }
  }

  async alarm(): Promise<void> {
    // Idle room: delete its state and close connections.
    for (const ws of this.sessions.keys()) {
      try {
        ws.close(1000, 'Room expired');
      } catch {
        // Already closed.
      }
    }
    this.sessions.clear();
    this.room = null;
    await this.ctx.storage.deleteAll();
  }
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
  });
}
