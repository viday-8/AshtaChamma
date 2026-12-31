import type { ClientAction, GameState } from '../game/types';
import type { Reaction } from '../game/reactions';
import type { BetView } from './coins';

/**
 * Messages between the browser and the room server (PRD 11.2 and 11.4).
 * The server decides the seat from the player's token, never from the client.
 */
export type ClientMessage =
  | { type: 'join'; token?: string; name?: string; /** The passcode of a private room. */ passcode?: string }
  | { type: 'action'; expectedVersion: number; action: ClientAction }
  | { type: 'chat'; text: string }
  /** Watch the room without playing: sees every update and can chat, but never plays. */
  | { type: 'watch'; name?: string; passcode?: string }
  /** The player is leaving on purpose (not a dropped connection): the others are told straight away. */
  | { type: 'leave' }
  /** A voice note (at most 10 s). The room checks it and relays it, like a chat message. */
  | { type: 'voice'; mime: string; ms: number; data: string }
  /** "I am typing / speaking" (kind), or stopped (null). Relayed to the others, never stored. */
  | { type: 'typing'; kind: 'text' | 'voice' | null }
  /** Team Up lobby: move a player to another team slot. The host can move anyone; others move only themselves. */
  | { type: 'move'; player: number; toSlot: number }
  /** Team Up lobby: the host starts the game once everyone has joined. */
  | { type: 'start' }
  /** A reaction to the whole table (see reactions.ts). The server checks it and the sender's seat. */
  | { type: 'react'; reaction: Reaction }
  /** After the game is over: this player votes to play again. Everyone still in the room must agree. */
  | { type: 'rematch' };

/** What the player sets up before creating a room. */
/** Who can join a room: anyone (public) or only with the passcode (private, the default). */
export type RoomVisibility = 'public' | 'private';

export type OnlineSetup = (
  | { mode: 'standard'; players: 2 | 3 | 4; /** Optional timer in minutes (20 or more): when time is up the most game points wins. */ timerMinutes?: number | null; /** Optional target: the first to reach this many game points wins. */ targetPoints?: number | null }
  | { mode: 'team'; players: number; teamSize: number; timerMinutes?: number | null }
) & { visibility?: RoomVisibility };

/** One player in a Team Up lobby. */
export interface LobbyPlayer {
  index: number;
  name: string | null;
  joined: boolean;
  /** The team slot (0 to 3) the player is in. */
  slot: number;
}

/** The Team Up lobby as the room shows it. The game cannot start from it yet (rules pending). */
export interface LobbyView {
  players: LobbyPlayer[];
  slots: number[][];
  teamSize: number;
  /** The player index that starts the game (the first to join). */
  host: number;
  /** Team Up (teams share a seat) or standard (each player has a seat). */
  teamMode: boolean;
  /** Has the host started the game? Once started, the room plays and this lobby is done. */
  started: boolean;
  /** Once started: the team seat each player's team plays from (-1 if none). */
  seatOf: number[];
}

/** Rematch votes after a game: the seats that said yes, and how many seats must say yes. */
export interface RematchView {
  seats: number[];
  needed: number;
}

export type ServerMessage =
  | { type: 'welcome'; roomId: string; seat: number; token: string }
  /** Answer to "watch": you are in the room as a spectator. */
  | { type: 'watching'; roomId: string }
  | { type: 'state'; state: GameState; claimedSeats: number[]; waitingFor: number[]; lobby?: LobbyView; rematch?: RematchView; serverNow?: number; offlineSeats?: number[]; /** Away seats whose player chose to leave. */ leftSeats?: number[]; stalled?: boolean; bet?: BetView; seatUsers?: Record<number, string>; /** How many people are watching. */ spectators?: number; /** Public or private; a private room's passcode (sent to the players inside only). */ visibility?: RoomVisibility; passcode?: string }
  | { type: 'error'; message: string }
  /** The room is closing (nobody was playing). The connection ends right after this. */
  | { type: 'closed'; reason: string }
  | { type: 'chat'; seat: number; name: string; text: string; voice?: { mime: string; ms: number; data: string } }
  | { type: 'typing'; seat: number; name: string; kind: 'text' | 'voice' | null }
  | { type: 'reaction'; id: number; seat: number; name: string; reaction: Reaction };

/** The room to make, with the stake each player puts in (a standard room always has one). */
export type CreateRoomRequest = OnlineSetup & { bet?: number };

/** One room in the list of rooms. Never carries the passcode. */
export interface RoomListing {
  code: string;
  visibility: RoomVisibility;
  started: boolean;
  players: number;
  seats: number;
  mode: 'standard' | 'timer' | 'target' | 'team';
  stake: number | null;
  host: string;
}

export interface CreateRoomResponse {
  roomId: string;
  /** A private room's passcode (made by the server). */
  passcode?: string;
}
