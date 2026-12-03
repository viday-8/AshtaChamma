import type { ClientAction, GameState } from '../game/types';
import type { SetupRequest } from '../game/playerConfig';

/**
 * Messages between the browser and the room server (PRD 11.2 and 11.4).
 * The server decides the seat from the player's token, never from the client.
 */
export type ClientMessage =
  | { type: 'join'; token?: string; name?: string }
  | { type: 'action'; expectedVersion: number; action: ClientAction }
  | { type: 'chat'; text: string };

export type ServerMessage =
  | { type: 'welcome'; roomId: string; seat: number; token: string }
  | { type: 'state'; state: GameState; claimedSeats: number[]; waitingFor: number[] }
  | { type: 'error'; message: string }
  | { type: 'chat'; seat: number; name: string; text: string };

export interface CreateRoomRequest extends SetupRequest {}

export interface CreateRoomResponse {
  roomId: string;
}
