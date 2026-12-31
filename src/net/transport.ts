import { cleanTargetPoints, cleanTimerMinutes } from '../game/points';
import { DEFAULT_ENTRY_POLICY, DEFAULT_EXTRA_TURN_POLICY } from '../game/entryEngine';
import { applyAction, createGame } from '../game/gameEngine';
import { buildSeats, type SetupRequest } from '../game/playerConfig';
import { buildTeamSeats } from '../game/teamSeats';
import type { TeamLayout } from '../game/teamLayout';
import type { ClientAction, GameConfig, GameState } from '../game/types';
import type { CreateRoomResponse, ServerMessage, ClientMessage, LobbyView, OnlineSetup, RematchView, RoomVisibility } from './protocol';
import type { ChatEvent, TypingEvent, TypingKind, VoiceNote } from './chat';
import type { Reaction, ReactionEvent } from '../game/reactions';
import type { BetView } from './coins';
import { getSession } from '../admin/session';

export interface RoomInfo {
  roomId: string;
  seat: number | null;
  token: string | null;
}

export interface RoomUpdate {
  state: GameState;
  claimedSeats: number[];
  waitingFor: number[];
  /** Team Up rooms: the lobby with its team layout. Absent for other rooms. */
  lobby?: LobbyView;
  /** Online, after the game: who has voted to play again. */
  rematch?: RematchView;
  /** The server's clock when this was sent (milliseconds), so the game clock agrees on every device. */
  serverNow?: number;
  /** Online: seats whose player has disconnected. */
  offlineSeats?: number[];
  /** Online: away seats whose player left on purpose. */
  leftSeats?: number[];
  /** Online: too few players are left to carry on, so the game waits for an invited player. */
  stalled?: boolean;
  /** Online: the coins at stake in this room (absent when there is no bet). */
  bet?: BetView;
  /** Online: the username of the signed-in player in each seat (guests are absent). */
  seatUsers?: Record<number, string>;
  /** Online: how many people are watching (not playing). */
  spectators?: number;
  /** Online: public or private room, and a private room's passcode. */
  visibility?: RoomVisibility;
  passcode?: string;
}

/**
 * PRD 11.2: the game engine never depends on a specific transport.
 * LocalGameTransport runs in the browser. WebSocketTransport talks to the room server.
 */
export interface GameTransport {
  /** Online: creates the room and joins it as the first player, under `name`. */
  createRoom(setup: SetupRequest | OnlineSetup, name?: string, bet?: number): Promise<RoomInfo>;
  /** Online, Team Up lobby: moves a player to another team slot (the host can move anyone). */
  moveLobbyPlayer?(player: number, toSlot: number): void;
  /** Online, after the game is over: votes to play again with the same players. */
  sendRematch?(): void;
  /** Online, Team Up lobby: the host starts the game once everyone has joined. */
  startLobbyGame?(): void;
  /** Online: joins a room. A new player gives `name`; a returning player uses the stored seat token. */
  joinRoom(roomId: string, token?: string | null, name?: string, passcode?: string): Promise<RoomInfo>;
  /** Online: watches a room without playing (chat only). Resolves once the room has accepted the viewer. */
  watchRoom?(roomId: string, name?: string, passcode?: string): Promise<RoomInfo>;
  leaveRoom(): Promise<void>;
  sendMove(action: ClientAction, expectedVersion: number): void;
  subscribeToUpdates(callback: (update: RoomUpdate) => void): () => void;
  subscribeToErrors(callback: (message: string) => void): () => void;
  /** Online: the room was closed by the server (nobody was playing). */
  subscribeToClosed?(callback: (reason: string) => void): () => void;
  currentState(): GameState | null;
  /** Online: the code of the room this transport is in. */
  currentRoomId?(): string | null;
  disconnect(): Promise<void>;
  /** Online only: sends a chat message to the room. */
  sendChat?(text: string): void;
  /** Online only: sends a voice note (at most 10 seconds) to the room. */
  sendVoice?(note: VoiceNote): void;
  /** Online only: tells the others you are typing or speaking (null = stopped). */
  sendTyping?(kind: TypingKind | null): void;
  /** Online only: receives the others' typing signals. */
  subscribeToTyping?(callback: (event: TypingEvent) => void): () => void;
  /** Online only: receives chat messages from the room. Returns an unsubscribe function. */
  subscribeToChat?(callback: (event: ChatEvent) => void): () => void;
  /** Sends a reaction. `fromSeat` is the seat it is sent for (a pass-and-play device can send for any seat). */
  sendReaction?(reaction: Reaction, fromSeat?: number): void;
  /** Receives reactions from every player, including your own. Returns an unsubscribe function. */
  subscribeToReactions?(callback: (event: ReactionEvent) => void): () => void;
}

type Listener<T> = (value: T) => void;

function emitTo<T>(listeners: Set<Listener<T>>, value: T) {
  listeners.forEach((l) => l(value));
}

/** The seat that is acting for a local action: whoever holds the device. */
function actingSeatFor(state: GameState, action: ClientAction): number {
  switch (action.type) {
    case 'THROW':
    case 'MOVE':
    case 'ENTER':
    case 'PAUSE':
    case 'RESUME':
    case 'TIME_UP':
      return state.currentSeat;
    case 'READY':
      return action.seat ?? state.currentSeat;
    case 'ACK_PASS':
      return state.passTo ?? state.currentSeat;
    case 'TEST_FINISH_COIN': {
      const coin = state.coins.find((c) => c.id === action.coinId);
      return coin ? coin.seat : state.currentSeat;
    }
  }
}

export interface LocalSettings {
  allowTestThrows: boolean;
}

export class LocalGameTransport implements GameTransport {
  private state: GameState | null;
  private updateListeners = new Set<Listener<RoomUpdate>>();
  private errorListeners = new Set<Listener<string>>();
  private readonly allowTestThrows: boolean;
  private reactionListeners = new Set<Listener<ReactionEvent>>();
  private reactionId = 0;

  /** Pass and play: a reaction is shown at once, for the seat it is sent for (the device's current player by default). */
  sendReaction(reaction: Reaction, fromSeat?: number): void {
    if (!this.state) return;
    const seat = fromSeat ?? this.state.currentSeat;
    this.reactionId += 1;
    const name = this.state.config.seats[seat]?.name ?? `Player ${seat + 1}`;
    emitTo(this.reactionListeners, { id: this.reactionId, seat, name, reaction });
  }

  subscribeToReactions(callback: Listener<ReactionEvent>): () => void {
    this.reactionListeners.add(callback);
    return () => this.reactionListeners.delete(callback);
  }

  constructor(options: { state?: GameState | null; allowTestThrows?: boolean } = {}) {
    this.state = options.state ?? null;
    this.allowTestThrows = options.allowTestThrows ?? true;
  }

  async createRoom(setup: SetupRequest): Promise<RoomInfo> {
    const config: GameConfig = {
      seats: buildSeats(setup),
      entryPolicy: DEFAULT_ENTRY_POLICY,
      extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
      allowTestThrows: this.allowTestThrows,
      passDevice: false, // the turn switches instantly; no pass dialog
      teamMode: setup.teamMode,
      timerMinutes: cleanTimerMinutes(setup.timerMinutes),
      targetPoints: cleanTargetPoints(setup.targetPoints),
      ...(setup.briefing ? { briefing: true } : {}),
    };
    this.state = createGame(config);
    this.emit();
    return { roomId: 'local', seat: null, token: null };
  }

  /** Team Up on one device: each team is a seat, and the device passes from team to team. */
  async createTeamGame(layout: TeamLayout, testMode?: boolean, names?: string[], briefing = false): Promise<RoomInfo> {
    const config: GameConfig = {
      seats: buildTeamSeats(layout, 'mixed', names ? (p) => names[p]?.trim() || `Player ${p + 1}` : undefined),
      entryPolicy: DEFAULT_ENTRY_POLICY,
      extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
      allowTestThrows: testMode ?? this.allowTestThrows,
      passDevice: true,
      teamMode: true,
      ...(briefing ? { briefing: true } : {}),
    };
    this.state = createGame(config);
    this.emit();
    return { roomId: 'local', seat: null, token: null };
  }

  async joinRoom(): Promise<RoomInfo> {
    throw new Error('Local games do not have rooms. Use online play to join a room.');
  }

  async leaveRoom(): Promise<void> {
    this.state = null;
  }

  sendMove(action: ClientAction, expectedVersion: number): void {
    if (!this.state) {
      emitTo(this.errorListeners, 'No game is running.');
      return;
    }
    if (expectedVersion !== this.state.version) {
      emitTo(this.errorListeners, 'The board changed. Please try again.');
      return;
    }
    const seat = actingSeatFor(this.state, action);
    const result = applyAction(this.state, { ...action, seat });
    if (!result.ok) {
      emitTo(this.errorListeners, result.error);
      return;
    }
    this.state = result.state;
    this.emit();
  }

  subscribeToUpdates(callback: Listener<RoomUpdate>): () => void {
    this.updateListeners.add(callback);
    if (this.state) callback(this.update());
    return () => this.updateListeners.delete(callback);
  }

  subscribeToErrors(callback: Listener<string>): () => void {
    this.errorListeners.add(callback);
    return () => this.errorListeners.delete(callback);
  }

  currentState(): GameState | null {
    return this.state;
  }

  async disconnect(): Promise<void> {
    this.updateListeners.clear();
    this.errorListeners.clear();
  }

  private update(): RoomUpdate {
    const state = this.state as GameState;
    return {
      state,
      claimedSeats: state.config.seats.map((s) => s.seat),
      waitingFor: [],
    };
  }

  private emit() {
    if (!this.state) return;
    const update = this.update();
    emitTo(this.updateListeners, update);
  }
}

const TOKEN_KEY_PREFIX = 'chintapikkala.room.';

export function tokenKey(roomId: string): string {
  return `${TOKEN_KEY_PREFIX}${roomId}`;
}

export function rememberRoomToken(roomId: string, seat: number, token: string): void {
  try {
    window.localStorage.setItem(tokenKey(roomId), JSON.stringify({ seat, token }));
  } catch {
    // Storage disabled: reconnecting will need the invite link again.
  }
}

export function recallRoomToken(roomId: string): string | null {
  try {
    const raw = window.localStorage.getItem(tokenKey(roomId));
    if (!raw) return null;
    return (JSON.parse(raw) as { token: string }).token ?? null;
  } catch {
    return null;
  }
}

/**
 * Browser client for the room server. Reconnects automatically using the
 * stored seat token, so a page refresh or a dropped network does not lose the seat.
 */
export class WebSocketTransport implements GameTransport {
  private socket: WebSocket | null = null;
  private roomId: string | null = null;
  private seat: number | null = null;
  private token: string | null = null;
  private closedByUser = false;
  /** True when this connection only watches. */
  private spectating = false;
  /** The name typed by a new player, sent when joining. */
  private name: string | null = null;
  /** The passcode of a private room, sent when joining or watching. */
  private passcode: string | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private state: GameState | null = null;
  private lastUpdate: RoomUpdate | null = null;
  private updateListeners = new Set<Listener<RoomUpdate>>();
  private errorListeners = new Set<Listener<string>>();
  private chatListeners = new Set<Listener<ChatEvent>>();
  private typingListeners = new Set<Listener<TypingEvent>>();
  private closedListeners = new Set<Listener<string>>();
  private reactionListeners = new Set<Listener<ReactionEvent>>();

  constructor(
    private readonly apiBase: string,
    private readonly wsBase: string,
  ) {}

  async createRoom(setup: SetupRequest | OnlineSetup, name?: string, bet?: number): Promise<RoomInfo> {
    let res: Response;
    const login = getSession();
    try {
      res = await fetch(`${this.apiBase}/api/rooms`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(login ? { authorization: `Bearer ${login.token}` } : {}) },
        body: JSON.stringify(bet === undefined ? setup : { ...setup, bet }),
      });
    } catch {
      throw new Error(
        this.apiBase.includes('localhost')
          ? `The local room server is not running. Start it with "npm run api:dev" in a second terminal, then try again.`
          : this.apiBase
          ? `Could not reach the game server at ${this.apiBase}. Check that the Worker is deployed and that this build points at its address.`
          : 'This build has no game server address (VITE_API_URL is not set), so online play cannot reach the server.',
      );
    }
    if (!res.ok) {
      const detail = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(detail?.error ?? `Could not create the room (${res.status}).`);
    }
    const body = (await res.json()) as CreateRoomResponse;
    return this.joinRoom(body.roomId, null, name, body.passcode);
  }

  /** Coming back to the app after switching away: the phone may have dropped the connection, so reconnect at once. */
  private watchVisibility() {
    if (this.visibilityWatched || typeof document === 'undefined') return;
    this.visibilityWatched = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || this.closedByUser || !this.roomId) return;
      const open = this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING);
      if (open) return;
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.connect(() => undefined, () => undefined);
    });
  }
  private visibilityWatched = false;

  /** Watches a room: no seat, no token. The room sends every update and passes chat both ways. */
  watchRoom(roomId: string, name?: string, passcode?: string): Promise<RoomInfo> {
    this.spectating = true;
    this.passcode = passcode?.trim() ? passcode.trim() : null;
    this.watchVisibility();
    this.roomId = roomId;
    this.closedByUser = false;
    this.name = name?.trim() ? name.trim() : null;
    this.token = null;
    return new Promise<RoomInfo>((resolve, reject) => {
      let settled = false;
      this.connect(
        (info) => { if (!settled) { settled = true; resolve(info); } },
        (err) => { if (!settled) { settled = true; reject(err); } },
      );
    });
  }

  joinRoom(roomId: string, token?: string | null, name?: string, passcode?: string): Promise<RoomInfo> {
    this.spectating = false;
    this.passcode = passcode?.trim() ? passcode.trim() : null;
    this.watchVisibility();
    this.roomId = roomId;
    this.closedByUser = false;
    this.name = name?.trim() ? name.trim() : null;
    this.token = token ?? recallRoomToken(roomId);
    return new Promise<RoomInfo>((resolve, reject) => {
      let settled = false;
      const onWelcome = (info: RoomInfo) => {
        if (!settled) {
          settled = true;
          resolve(info);
        }
      };
      this.connect((info) => onWelcome(info), (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
    });
  }

  private connect(onWelcome: (info: RoomInfo) => void, onFail: (err: Error) => void) {
    if (!this.roomId) return;
    // The login token rides in the address (a WebSocket cannot send headers): the server uses it to know whose coins to use.
    const login = getSession();
    const socket = new WebSocket(`${this.wsBase}/api/rooms/${this.roomId}/ws${login ? `?auth=${encodeURIComponent(login.token)}` : ''}`);
    this.socket = socket;
    // Until the server has welcomed this player, a failure is a failed join, not a dropped connection.
    let welcomed = false;

    socket.onopen = () => {
      const first: ClientMessage = this.spectating
        ? { type: 'watch', name: this.name ?? undefined, passcode: this.passcode ?? undefined }
        : { type: 'join', token: this.token ?? undefined, name: this.name ?? undefined, passcode: this.passcode ?? undefined };
      socket.send(JSON.stringify(first));
    };

    socket.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (message.type === 'welcome') {
        welcomed = true;
        this.seat = message.seat;
        this.token = message.token;
        rememberRoomToken(message.roomId, message.seat, message.token);
        onWelcome({ roomId: message.roomId, seat: message.seat, token: message.token });
      } else if (message.type === 'watching') {
        welcomed = true;
        this.seat = null;
        onWelcome({ roomId: message.roomId, seat: -1, token: '' });
      } else if (message.type === 'state') {
        this.state = message.state;
        const update: RoomUpdate = {
          state: message.state,
          claimedSeats: message.claimedSeats,
          waitingFor: message.waitingFor,
          lobby: message.lobby,
          rematch: message.rematch,
          serverNow: message.serverNow,
          offlineSeats: message.offlineSeats,
          leftSeats: message.leftSeats,
          stalled: message.stalled,
          bet: message.bet,
          seatUsers: message.seatUsers,
          spectators: message.spectators,
          visibility: message.visibility,
          passcode: message.passcode,
        };
        this.lastUpdate = update;
        emitTo(this.updateListeners, update);
      } else if (message.type === 'chat') {
        emitTo(this.chatListeners, { seat: message.seat, name: message.name, text: message.text, ...(message.voice ? { voice: message.voice } : {}) });
      } else if (message.type === 'typing') {
        emitTo(this.typingListeners, { seat: message.seat, name: message.name, kind: message.kind });
      } else if (message.type === 'reaction') {
        emitTo(this.reactionListeners, { id: message.id, seat: message.seat, name: message.name, reaction: message.reaction });
      } else if (message.type === 'closed') {
        // The server closed the room: do not try to reconnect to it.
        this.closedByUser = true;
        emitTo(this.closedListeners, message.reason);
      } else if (message.type === 'error') {
        if (!welcomed) {
          // The join was refused (full room, name taken, unknown room): stop, and report it.
          this.closedByUser = true;
          socket.close();
          onFail(new Error(message.message));
          return;
        }
        emitTo(this.errorListeners, message.message);
      }
    };

    socket.onerror = () => {
      if (!welcomed) onFail(new Error('Could not reach the game server.'));
    };

    socket.onclose = () => {
      if (this.closedByUser) return;
      if (!welcomed) {
        // The room could not be opened at all (for example, it does not exist): do not keep retrying.
        onFail(new Error('That room was not found, or the game server is not reachable.'));
        return;
      }
      // Try again after a short delay, keeping the same seat token.
      this.reconnectTimer = setTimeout(() => {
        this.connect(() => undefined, () => undefined);
      }, 1500);
    };
  }

  sendMove(action: ClientAction, expectedVersion: number): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      emitTo(this.errorListeners, 'Not connected to the game. Reconnecting…');
      return;
    }
    const message: ClientMessage = { type: 'action', expectedVersion, action };
    this.socket.send(JSON.stringify(message));
  }

  subscribeToUpdates(callback: Listener<RoomUpdate>): () => void {
    this.updateListeners.add(callback);
    // A state message may arrive before the screen subscribes, so replay the latest one.
    if (this.lastUpdate) callback(this.lastUpdate);
    return () => this.updateListeners.delete(callback);
  }

  subscribeToErrors(callback: Listener<string>): () => void {
    this.errorListeners.add(callback);
    return () => this.errorListeners.delete(callback);
  }

  subscribeToClosed(callback: Listener<string>): () => void {
    this.closedListeners.add(callback);
    return () => this.closedListeners.delete(callback);
  }

  startLobbyGame(): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      emitTo(this.errorListeners, 'Not connected to the room. Reconnecting…');
      return;
    }
    const message: ClientMessage = { type: 'start' };
    this.socket.send(JSON.stringify(message));
  }

  moveLobbyPlayer(player: number, toSlot: number): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      emitTo(this.errorListeners, 'Not connected to the room. Reconnecting…');
      return;
    }
    const message: ClientMessage = { type: 'move', player, toSlot };
    this.socket.send(JSON.stringify(message));
  }

  sendRematch(): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      emitTo(this.errorListeners, 'Not connected to the game. Reconnecting…');
      return;
    }
    const message: ClientMessage = { type: 'rematch' };
    this.socket.send(JSON.stringify(message));
  }

  sendChat(text: string): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      emitTo(this.errorListeners, 'Not connected to the game. Reconnecting…');
      return;
    }
    const message: ClientMessage = { type: 'chat', text };
    this.socket.send(JSON.stringify(message));
  }

  sendVoice(note: VoiceNote): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      emitTo(this.errorListeners, 'Not connected to the game. Reconnecting…');
      return;
    }
    const message: ClientMessage = { type: 'voice', mime: note.mime, ms: note.ms, data: note.data };
    this.socket.send(JSON.stringify(message));
  }

  /** A typing signal is a hint: when the connection is down it is dropped quietly (no error message). */
  sendTyping(kind: TypingKind | null): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const message: ClientMessage = { type: 'typing', kind };
    this.socket.send(JSON.stringify(message));
  }

  subscribeToTyping(callback: Listener<TypingEvent>): () => void {
    this.typingListeners.add(callback);
    return () => this.typingListeners.delete(callback);
  }

  sendReaction(reaction: Reaction): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      emitTo(this.errorListeners, 'Not connected to the game. Reconnecting…');
      return;
    }
    const message: ClientMessage = { type: 'react', reaction };
    this.socket.send(JSON.stringify(message));
  }

  subscribeToReactions(callback: Listener<ReactionEvent>): () => void {
    this.reactionListeners.add(callback);
    return () => this.reactionListeners.delete(callback);
  }

  subscribeToChat(callback: Listener<ChatEvent>): () => void {
    this.chatListeners.add(callback);
    return () => this.chatListeners.delete(callback);
  }

  currentState(): GameState | null {
    return this.state;
  }

  mySeat(): number | null {
    return this.seat;
  }

  currentRoomId(): string | null {
    return this.roomId;
  }

  async leaveRoom(): Promise<void> {
    await this.disconnect();
  }

  async disconnect(): Promise<void> {
    // Leaving on purpose: said out loud first, so the others see "left the game" at once and not a 30 second "reconnecting".
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      const message: ClientMessage = { type: 'leave' };
      try { this.socket.send(JSON.stringify(message)); } catch { /* closing anyway */ }
    }
    this.closedByUser = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.socket?.close();
    this.socket = null;
  }
}
