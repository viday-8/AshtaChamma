/**
 * Player accounts. A player can use the game as a guest (nothing is stored on the server) or sign in
 * with Google. From Google we keep the email address and nothing else: no name, no picture.
 * The display name and picture are chosen by the player, inside the game.
 */
export interface Account {
  id: string;
  role: 'admin' | 'user';
  /** What other players see. Chosen by the player; it is not the login name. */
  displayName: string;
  /** A small picture the player chose (a data URL), or null. */
  avatar: string | null;
  /** An email the player typed for contact. Not verified. */
  contactEmail: string | null;
  /** The email Google confirmed when the player signed in with Google, or null if not linked. Only the owner sees it. */
  googleEmail: string | null;
  /** The language this player chose as their default: used every time they sign in. Null until they choose one. */
  language?: 'en' | 'te' | 'hi' | null;
  /** What the account signs in with: the admin's username, or "Google". */
  loginName: string;
  createdAt: number;
  /** Experience points (50 for each level). Only ever goes up. */
  xp?: number;
  /** Lifetime coins killed and coins lost (kill/death ratio), and games played and won. */
  kills?: number;
  deaths?: number;
  played?: number;
  won?: number;
}

export interface ProfilePatch {
  displayName?: string;
  avatar?: string | null;
  contactEmail?: string | null;
  language?: 'en' | 'te' | 'hi' | null;
}

export const DISPLAY_NAME_MAX = 24;
export const AVATAR_MAX_CHARS = 45_000;

/** A finished game kept for a signed-in player (the same shape as the local game history). */
export interface HistoryItem {
  id: string;
  finishedAt: string;
  winnerName: string;
  seatNames: string[];
  captures: number[];
  turns: number;
  /** How long the game took, in seconds. */
  seconds?: number;
  mode: 'local' | 'online';
}

export interface AuthResult {
  token: string;
  expiresAt: number;
  account: Account;
}
