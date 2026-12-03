import { chooseBotAction, chooseBotThrow } from '../../src/game/botEngine';
import { actionForMove } from '../../src/game/movementEngine';
import { DEFAULT_ENTRY_POLICY, DEFAULT_EXTRA_TURN_POLICY } from '../../src/game/entryEngine';
import { applyAction, createGame } from '../../src/game/gameEngine';
import { buildSeats, cleanPlayerName, validateSetup, type SetupRequest } from '../../src/game/playerConfig';
import { rollSeeds } from '../../src/game/seedEngine';
import type { ClientAction, GameConfig, GameState } from '../../src/game/types';

/**
 * The authoritative room logic (PRD 11.4). Pure TypeScript with no Cloudflare
 * APIs, so it can be unit tested. The Durable Object only stores it and talks
 * over WebSockets.
 */
export interface RoomData {
  roomId: string;
  config: GameConfig;
  game: GameState;
  /** Seat token → seat index. Tokens let a player reconnect to their seat. */
  tokens: Record<string, number>;
  createdAt: number;
  lastActiveAt: number;
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface RoomCreateRequest extends SetupRequest {
  roomId: string;
}

export class RoomCore {
  private data: RoomData;

  private constructor(data: RoomData) {
    this.data = data;
  }

  static create(request: RoomCreateRequest, now: number = Date.now()): RoomCore {
    const problems = validateSetup(request);
    if (problems.length) throw new Error(problems.join(' '));
    const config: GameConfig = {
      seats: buildSeats(request),
      entryPolicy: DEFAULT_ENTRY_POLICY,
      extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
      // Online play still uses test mode, since the seed mapping is not yet confirmed (PRD gate G2).
      allowTestThrows: true,
      // Each human has their own device online, so the pass screen is not used.
      passDevice: false,
      teamMode: false,
    };
    return new RoomCore({
      roomId: request.roomId,
      config,
      game: createGame(config),
      tokens: {},
      createdAt: now,
      lastActiveAt: now,
    });
  }

  static fromData(data: RoomData): RoomCore {
    return new RoomCore(data);
  }

  snapshot(): RoomData {
    return this.data;
  }

  state(): GameState {
    return this.data.game;
  }

  roomId(): string {
    return this.data.roomId;
  }

  claimedSeats(): number[] {
    return [...new Set(Object.values(this.data.tokens))].sort((a, b) => a - b);
  }

  humanSeats(): number[] {
    return this.data.config.seats.filter((s) => s.kind === 'human').map((s) => s.seat);
  }

  /** Human seats nobody has joined yet. The game waits until this is empty. */
  waitingFor(): number[] {
    const claimed = new Set(this.claimedSeats());
    return this.humanSeats().filter((seat) => !claimed.has(seat));
  }

  /**
   * A player joins. A known token gets its seat back. A new player takes the first open human seat,
   * and the name they typed becomes that seat's name (names must be unique in the room).
   */
  join(token: string | undefined, name?: string, now: number = Date.now()): Result<{ seat: number; token: string }> {
    this.data.lastActiveAt = now;
    if (token !== undefined && this.data.tokens[token] !== undefined) {
      return { ok: true, seat: this.data.tokens[token], token };
    }
    const open = this.waitingFor()[0];
    if (open === undefined) return { ok: false, error: 'This room is full.' };
    const typed = cleanPlayerName(name ?? '');
    if (typed) {
      const taken = this.data.config.seats.some(
        (s) => this.claimedSeats().includes(s.seat) && s.name.toLowerCase() === typed.toLowerCase(),
      );
      if (taken) return { ok: false, error: 'That name is already taken in this room. Pick another.' };
      this.setSeatName(open, typed);
    }
    const newToken = generateToken();
    this.data.tokens[newToken] = open;
    return { ok: true, seat: open, token: newToken };
  }

  /** The seat and name behind a player's token, for chat. Chat is not stored in the room. */
  senderFor(token: string | undefined): { seat: number; name: string } | null {
    if (token === undefined) return null;
    const seat = this.data.tokens[token];
    if (seat === undefined) return null;
    return { seat, name: this.data.game.config.seats[seat]?.name ?? `Player ${seat + 1}` };
  }

  /** Sets a seat's name in both the room config and the game state (they are separate copies once stored). */
  private setSeatName(seat: number, name: string): void {
    const rename = (seats: GameConfig['seats']) => seats.map((s) => (s.seat === seat ? { ...s, name } : s));
    this.data.config = { ...this.data.config, seats: rename(this.data.config.seats) };
    this.data.game = {
      ...this.data.game,
      config: { ...this.data.game.config, seats: rename(this.data.game.config.seats) },
    };
  }

  actionFor(token: string | undefined, expectedVersion: number, action: ClientAction, now: number = Date.now()): Result {
    this.data.lastActiveAt = now;
    const seat = token === undefined ? undefined : this.data.tokens[token];
    if (seat === undefined) return { ok: false, error: 'Join the room before playing.' };
    if (this.waitingFor().length > 0) {
      return { ok: false, error: 'Waiting for every player to join before the game starts.' };
    }
    if (expectedVersion !== this.data.game.version) {
      return { ok: false, error: 'Out of date: the board changed. Your move was not applied.' };
    }
    // PRD 11.4: the server, not the client, rolls the seeds.
    if (action.type === 'TEST_FINISH_COIN') {
      return { ok: false, error: 'Test actions are not available in online games.' };
    }
    const authoritative: ClientAction =
      action.type === 'THROW' ? { type: 'THROW', source: { kind: 'seeds', faces: rollSeeds() } } : action;
    const result = applyAction(this.data.game, { ...authoritative, seat });
    if (!result.ok) return { ok: false, error: result.error };
    this.data.game = result.state;
    return { ok: true };
  }

  /** True when the server should play a bot turn now. */
  needsBotStep(): boolean {
    if (this.waitingFor().length > 0) return false;
    const game = this.data.game;
    if (game.phase !== 'AWAIT_THROW' && game.phase !== 'AWAIT_MOVE') return false;
    return this.data.config.seats[game.currentSeat]?.kind === 'bot';
  }

  /** Plays one bot action through the same engine as humans. */
  botStep(now: number = Date.now()): boolean {
    if (!this.needsBotStep()) return false;
    const game = this.data.game;
    const seat = game.currentSeat;
    if (game.phase === 'AWAIT_THROW') {
      const source = chooseBotThrow(game);
      const result = applyAction(game, { type: 'THROW', seat, source });
      if (!result.ok) return false;
      this.data.game = result.state;
    } else if (game.pending.length) {
      const move = chooseBotAction(game, seat);
      if (!move) return false;
      const result = applyAction(game, { ...actionForMove(move), seat });
      if (!result.ok) return false;
      this.data.game = result.state;
    }
    this.data.lastActiveAt = now;
    return true;
  }
}

const TOKEN_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

function generateToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join('');
}
