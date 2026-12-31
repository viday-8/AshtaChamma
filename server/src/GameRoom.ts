import { RoomCore, type RoomCreateRequest, type RoomData } from './roomCore';
import type { ClientMessage, ServerMessage } from '../../src/net/protocol';
import { BUILTIN_ALLOWED, isReaction, type AllowedReactions } from '../../src/game/reactions';
import { cleanChatText, cleanTyping, cleanVoice } from '../../src/net/chat';

/** Bots play instantly. */
const BOT_DELAY_MS = 0;
/** How long the game waits for a player who left before it plays their turn (ms). */
const ABSENT_GRACE_MS = 8000;
/** A waiting player whose connection dropped keeps their place this long (a closed browser, a lost signal) before it is freed. */
const LOBBY_HOLD_MS = 10 * 60 * 1000;
const STORAGE_KEY = 'room';
/** Minimum time between chat messages from one player (ms). */
const CHAT_MIN_GAP_MS = 400;
/** Minimum time between voice notes from one player (ms). */
const VOICE_MIN_GAP_MS = 1500;
/** The most people who can watch one room. */
export const MAX_SPECTATORS = 10;
/** Minimum time between reactions from one player (ms). Stops spamming. */
const REACT_MIN_GAP_MS = 700;

interface Env {
  GAME_ROOM: DurableObjectNamespace;
  /** The list of emojis, phrases and clips the admin manages (reactions are checked against it). */
  CATALOG?: DurableObjectNamespace;
  /** The accounts and their coin ledger (stakes are taken and prizes paid here). */
  ACCOUNTS?: DurableObjectNamespace;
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
  /** When each connection last sent a voice note. */
  private voiceAt = new WeakMap<WebSocket, number>();
  /** When each connection last sent a typing signal. */
  private typingAt = new WeakMap<WebSocket, number>();
  /** Players who left on purpose (by token). Only kept while the room is awake: after that the seat just shows as away. */
  private leftOnPurpose = new Set<string>();
  /** When each connection last sent a reaction (for the short gap). */
  private reactAt = new WeakMap<WebSocket, number>();
  private reactionId = 0;
  /** People watching (not playing), with the name they chose. They are kept apart from the players on purpose. */
  private spectators = new Map<WebSocket, string>();
  /** The account each connection signed in with (null for a guest). Set by the Worker from a verified login, never by the page. */
  private accountOf = new WeakMap<WebSocket, string | null>();
  /** Players whose stake is being taken right now: the game cannot start until they are in or out. */
  private paying = 0;

  /** Asks the coin ledger to do something. Null if the ledger cannot be reached. */
  private async coin(op: Record<string, unknown>): Promise<{ ok?: boolean; error?: string; balance?: number } | null> {
    const ns = this.env.ACCOUNTS;
    if (!ns) return null;
    try {
      const res = await ns.get(ns.idFromName('global')).fetch('https://accounts/rpc', { method: 'POST', body: JSON.stringify(op) });
      return (await res.json()) as { ok?: boolean; error?: string; balance?: number };
    } catch {
      return null;
    }
  }

  /** Gives a stake back. Retried once; the reference makes a repeat harmless. */
  private async refund(account: string | null, ref: string, amount: number): Promise<void> {
    if (!account) return;
    const op = { op: 'coinCredit', id: account, amount, kind: 'refund', ref };
    if (!(await this.coin(op))?.ok) await this.coin(op);
  }

  /** The game is over: count it for each signed-in player (once). A failure is not retried; stats are only a display. */
  private async recordStats(): Promise<void> {
    const room = this.room;
    const players = room?.statsToRecord();
    if (!room || !players || players.length === 0) return;
    await this.save();
    await this.coin({ op: 'f:gameDone', id: 'room', players });
  }

  /** The game is over: pay the prizes (once). The ledger ignores a repeated reference, so a retry cannot pay twice. */
  private async settle(): Promise<void> {
    const room = this.room;
    if (!room) return;
    const prizes = room.settleWinnings();
    if (!prizes) return;
    try {
      for (const prize of prizes) {
        if (!prize.account) continue; // a guest keeps nothing
        const res = await this.coin({ op: 'coinCredit', id: prize.account, amount: prize.amount, kind: 'prize', ref: prize.ref });
        if (!res?.ok) throw new Error('The coin ledger did not accept a prize.');
      }
    } catch (e) {
      room.unsettle();
      console.error('Settling the bet failed; it will be tried again', e);
      return;
    }
    await this.save();
  }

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

  private lastListed = '';
  private lastListedAt = 0;

  /** Keeps the list of rooms up to date: reports when something people see in the list changes, and now and then to stay listed. */
  private async listRoom(): Promise<void> {
    const room = this.room;
    if (!room || !this.env.ACCOUNTS) return;
    const over = room.state().winner !== null;
    const listing = over ? null : room.listing();
    const key = JSON.stringify(listing);
    const now = Date.now();
    if (key === this.lastListed && now - this.lastListedAt < 120_000) return;
    this.lastListed = key;
    this.lastListedAt = now;
    await this.coin(listing ? { op: 'roomUpsert', code: room.roomId(), listing } : { op: 'roomRemove', code: room.roomId() });
  }

  private async save(): Promise<void> {
    if (!this.room) return;
    await this.ctx.storage.put(STORAGE_KEY, this.room.snapshot());
    await this.listRoom();
    // The alarm also wakes the room when a held lobby place is due to be freed.
    const sweep = this.room.nextLobbySweepAt(LOBBY_HOLD_MS);
    const timeUp = this.room.timeUpAt();
    const soonest = Math.min(this.room.expiryAt(), sweep ?? Infinity, timeUp ?? Infinity);
    await this.ctx.storage.setAlarm(soonest);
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

    // What a room's bet is, before someone joins (the join screen shows it).
    if (url.pathname === '/info' && request.method === 'GET') {
      const room = await this.load();
      if (!room) return json({ error: 'Room not found.' }, 404);
      return json({ bet: room.betView(), full: room.waitingFor().length === 0, visibility: room.visibility(), started: room.listing().started }, 200);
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
      const who = request.headers.get('x-player-id');
      this.accountOf.set(server, who && /^(u_[a-f0-9]{24}|admin)$/.test(who) ? who : null);

      server.addEventListener('message', (event) => {
        const raw = String(event.data);
        // "I am leaving" is noted at once (before anything awaits), because the connection closes right behind it.
        if (raw.length < 40 && raw.includes('"leave"')) {
          const token = this.sessions.get(server);
          if (token) this.leftOnPurpose.add(token);
          return;
        }
        void this.onMessage(server, raw);
      });
      const left = () => {
        const token = this.sessions.get(server);
        this.sessions.delete(server);
        this.spectators.delete(server);
        void this.afterLeave(token);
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

    if (raw.length > 200_000) {
      this.send(ws, { type: 'error', message: 'That message is too large.' });
      return;
    }
    let message: ClientMessage;
    try {
      message = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(ws, { type: 'error', message: 'Could not read that message.' });
      return;
    }

    if (message.type === 'watch') {
      if (!room.passcodeOk(message.passcode)) {
        this.send(ws, { type: 'error', message: 'Wrong passcode.' });
        return;
      }
      if (this.sessions.get(ws) !== undefined) {
        this.send(ws, { type: 'error', message: 'You are playing in this room.' });
        return;
      }
      if (!this.spectators.has(ws) && this.spectators.size >= MAX_SPECTATORS) {
        this.send(ws, { type: 'error', message: 'This room has enough people watching already.' });
        return;
      }
      const name = cleanChatText(String(message.name ?? '')).slice(0, 20) || 'Guest';
      this.spectators.set(ws, name);
      this.send(ws, { type: 'watching', roomId: room.roomId() });
      this.broadcast();
      return;
    }

    if (this.spectators.has(ws)) {
      // A spectator can only chat: no moves, no joining, no reactions of their own.
      if (message.type !== 'chat') {
        if (message.type === 'join' || message.type === 'action') this.send(ws, { type: 'error', message: 'You are watching this game.' });
        return;
      }
      const text = cleanChatText(String(message.text ?? ''));
      if (!text) return;
      const nowAt = Date.now();
      if (nowAt - (this.chatAt.get(ws) ?? 0) < CHAT_MIN_GAP_MS) return;
      this.chatAt.set(ws, nowAt);
      const event: ServerMessage = { type: 'chat', seat: -1, name: `👁 ${this.spectators.get(ws)}`, text };
      for (const socket of this.audience()) this.send(socket, event);
      return;
    }

    if (message.type === 'join') {
      const returning = room.holdsPlace(message.token);
      if (!returning && !room.passcodeOk(message.passcode)) {
        this.send(ws, { type: 'error', message: 'Wrong passcode.' });
        return;
      }
      const joined = room.join(message.token, message.name, Date.now(), this.connectedTokens());
      if (!joined.ok) {
        this.send(ws, { type: 'error', message: joined.error });
        return;
      }
      // A new player in a bet room pays the stake (a player coming back with their token has paid already).
      const bet = room.betInfo();
      if (bet && !returning) {
        const account = this.accountOf.get(ws) ?? null;
        // A guest room is for guests only. An account room also lets a guest sit in, playing for fun: no stake, no prize, no XP.
        if (bet.guestRoom && account !== null) {
          room.leaveLobby(joined.token);
          this.send(ws, { type: 'error', message: bet.guestRoom ? 'This is a guest room. Sign out to join it, or create your own room.' : `This room has a bet of ${bet.stake} coins. Create an account to join it (guests can bet up to 100).` });
          return;
        }
        if (account) room.recordStake(joined.token, account);
        if (account) {
          this.paying += 1;
          const paid = await this.coin({ op: 'coinDebit', id: account, amount: bet.stake, ref: room.stakeRef(joined.token) });
          this.paying -= 1;
          if (!paid?.ok) {
            room.leaveLobby(joined.token);
            await this.save();
            this.broadcast();
            this.send(ws, { type: 'error', message: paid?.error ?? 'Could not take the bet. Try again.' });
            return;
          }
        }
      }
      // A signed-in player is known by username, so others can open their profile card.
      const accountId = this.accountOf.get(ws) ?? null;
      if (accountId && !room.hasAccount(joined.token)) {
        const who = (await this.coin({ op: 'who', id: accountId })) as { username?: string | null } | null;
        // Known by username; a player without one (Google sign-in) is known by account id, so XP and the profile card still work.
        if (typeof who?.username === 'string') room.bindAccount(joined.token, { id: accountId, username: who.username || accountId });
      }
      this.sessions.set(ws, joined.token);
      this.leftOnPurpose.delete(joined.token);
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
      room.touch(now);
      await this.save();
      this.reactionId += 1;
      // Sent to every joined player. Nothing is stored.
      const event: ServerMessage = { type: 'reaction', id: this.reactionId, seat: who.seat, name: who.name, reaction: message.reaction };
      for (const socket of this.audience()) this.send(socket, event);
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
      if (this.paying > 0) {
        this.send(ws, { type: 'error', message: 'Someone is still joining. Try again in a moment.' });
        return;
      }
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
      room.touch(now);
      await this.save();
      // Relayed to every joined player and spectator. Nothing is saved.
      const event: ServerMessage = { type: 'chat', seat: who.seat, name: who.name, text };
      for (const socket of this.audience()) this.send(socket, event);
      return;
    }

    if (message.type === 'typing') {
      const who = room.senderFor(this.sessions.get(ws));
      if (!who) return;
      const kind = cleanTyping(message.kind);
      const now = Date.now();
      // A hint, not an action: it does not keep the room awake, is not saved, and is dropped if it comes too fast (a stop always goes through).
      if (kind !== null && now - (this.typingAt.get(ws) ?? 0) < 400) return;
      this.typingAt.set(ws, now);
      const event: ServerMessage = { type: 'typing', seat: who.seat, name: who.name, kind };
      for (const [socket, token] of this.sessions) {
        if (socket !== ws && token !== undefined) this.send(socket, event);
      }
      return;
    }

    if (message.type === 'voice') {
      const who = room.senderFor(this.sessions.get(ws));
      if (!who) {
        this.send(ws, { type: 'error', message: 'Join the room before chatting.' });
        return;
      }
      const note = cleanVoice(message);
      if (!note) {
        this.send(ws, { type: 'error', message: 'That voice message could not be sent.' });
        return;
      }
      const now = Date.now();
      if (now - (this.voiceAt.get(ws) ?? 0) < VOICE_MIN_GAP_MS) {
        this.send(ws, { type: 'error', message: 'Wait a moment before sending another message.' });
        return;
      }
      this.voiceAt.set(ws, now);
      room.touch(now);
      // Relayed at once to the other players first, then back to the sender (who only shows it). Nothing of the audio is saved,
      // and the room's activity time is saved after the relay, so the note is not held up by a storage write.
      const event: ServerMessage = { type: 'chat', seat: who.seat, name: who.name, text: '', voice: note };
      for (const socket of this.audience()) if (socket !== ws) this.send(socket, event);
      this.send(ws, event);
      await this.save();
      return;
    }

    if (message.type === 'action') {
      if (await this.endIfTimeUp()) return;
      const token = this.sessions.get(ws);
      const result = room.actionFor(token, message.expectedVersion, message.action);
      if (!result.ok) {
        this.send(ws, { type: 'error', message: result.error });
        return;
      }
      await this.save();
      await this.settle();
      await this.recordStats();
      this.broadcast();
      this.ensureBotTurn();
    }
  }

  /** Everyone who hears the chat and reactions: joined players and spectators. */
  private audience(): WebSocket[] {
    return [...this.sessions.keys()].filter((ws) => this.sessions.get(ws) !== undefined || this.spectators.has(ws));
  }

  private connectedTokens(): string[] {
    return [...this.sessions.values()].filter((t): t is string => t !== undefined);
  }

  /** Someone left: if the players who stayed have all voted for a rematch, it starts now. */
  private async afterLeave(token?: string): Promise<void> {
    const room = await this.load();
    if (!room) return;
    // Left the lobby of a bet room before the game began (and has not come back on another connection):
    //  - on purpose (Home, Leave room): the place is freed at once and the stake given back;
    //  - the connection just dropped (a closed browser): the place is held for a while, so they can come back to it.
    if (token !== undefined && !this.connectedTokens().includes(token)) {
      if (this.leftOnPurpose.has(token)) {
        const back = room.leaveLobby(token);
        if (back) {
          await this.refund(back.account, back.ref, back.amount);
          await this.save();
        }
      } else if (room.markLobbyAbsent(token, Date.now())) {
        await this.save();
      }
    }
    if (room.rematchAfterLeave(this.connectedTokens())) {
      await this.save();
      this.ensureBotTurn();
    }
    this.broadcast();
    this.ensureBotTurn();
  }

  private readyTimer: ReturnType<typeof setTimeout> | null = null;
  private startTimer: ReturnType<typeof setTimeout> | null = null;

  private ensureBotTurn(): void {
    const connected = this.connectedTokens();
    const room = this.room;
    if (room && room.briefingOpen(Date.now())) {
      const at = room.startsAt();
      if (at === null && !this.readyTimer) {
        // Waiting for Ready taps: after a minute the room makes everyone ready.
        this.readyTimer = setTimeout(() => { this.readyTimer = null; void this.forceReady(); }, 60000);
      } else if (at !== null && !this.startTimer) {
        // The 3-2-1 is running: once it ends, the bots (or an absent player's turn) get going.
        this.startTimer = setTimeout(() => { this.startTimer = null; this.ensureBotTurn(); }, Math.max(0, at - Date.now()) + 60);
      }
      return;
    }
    if (this.botTimer || !this.room?.needsBotStep(connected)) return;
    // A player who left gets a short moment to come back before the game plays for them.
    const delay = this.room.nextStepIsAbsent(connected) ? ABSENT_GRACE_MS : BOT_DELAY_MS;
    this.botTimer = setTimeout(() => {
      this.botTimer = null;
      void this.runBotStep();
    }, delay);
  }

  private async forceReady(): Promise<void> {
    const room = await this.load();
    if (!room || !room.readyAll()) return;
    await this.save();
    this.broadcast();
    this.ensureBotTurn();
  }

  private async runBotStep(): Promise<void> {
    if (await this.endIfTimeUp()) return;
    const room = await this.load();
    if (!room || !room.botStep(Date.now(), this.connectedTokens())) return;
    await this.save();
    await this.settle();
    await this.recordStats();
    this.broadcast();
    this.ensureBotTurn();
  }

  /** The seats of players who chose to leave and have not come back. */
  private leftSeats(room: RoomCore): number[] {
    const out: number[] = [];
    for (const token of this.leftOnPurpose) {
      const seat = room.senderFor(token)?.seat;
      if (seat !== undefined) out.push(seat);
    }
    return out;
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
      offlineSeats: room.offlineSeats(this.connectedTokens()),
      leftSeats: this.leftSeats(room),
      stalled: room.stalled(this.connectedTokens()),
      ...(room.seatUsers() ? { seatUsers: room.seatUsers()! } : {}),
      serverNow: Date.now(),
      ...(this.spectators.size > 0 ? { spectators: this.spectators.size } : {}),
      ...(room.betView() ? { bet: room.betView()! } : {}),
      visibility: room.visibility(),
      ...(room.passcode() ? { passcode: room.passcode()! } : {}),
    };
    for (const [ws, token] of this.sessions) {
      // Someone who has connected but not been let in (no seat, not watching) gets nothing from a private room.
      if (token === undefined && !this.spectators.has(ws) && room.visibility() === 'private') continue;
      this.send(ws, message);
    }
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      this.sessions.delete(ws);
    }
  }

  /** A timed game whose time is up ends now (the most game points wins), then the prizes and stats are settled. */
  private async endIfTimeUp(): Promise<boolean> {
    const room = await this.load();
    if (!room || !room.timeUp(Date.now())) return false;
    await this.save();
    await this.settle();
    await this.recordStats();
    this.broadcast();
    return true;
  }

  async alarm(): Promise<void> {
    await this.endIfTimeUp();
    const room = await this.load();
    // Places held for waiting players who never came back are freed now (their stakes given back).
    if (room) {
      const freed = room.sweepLobbyAbsent(Date.now(), LOBBY_HOLD_MS, this.connectedTokens());
      for (const back of freed) await this.refund(back.account, back.ref, back.amount);
      if (freed.length > 0) {
        await this.save();
        this.broadcast();
      }
    }
    // Not yet time (the room was active since the alarm was set): wait again.
    if (room && Date.now() < room.expiryAt()) {
      await this.save();
      return;
    }
    // Idle room: tell the players, then delete its state and close connections.
    // A bet game that never finished: everyone gets their stake back.
    await this.settle(); // a finished game whose prizes were not paid yet is paid, not refunded
    for (const back of room?.refundAll() ?? []) await this.refund(back.account, back.ref, back.amount);
    const reason = room?.closingReason() ?? 'The room expired.';
    for (const ws of this.sessions.keys()) {
      try {
        this.send(ws, { type: 'closed', reason });
        ws.close(1000, 'Room expired');
      } catch {
        // Already closed.
      }
    }
    this.sessions.clear();
    this.spectators.clear();
    if (room) await this.coin({ op: 'roomRemove', code: room.roomId() });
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
