/** Chat in online games. Messages are not stored: each one is shown for a while, then gone. */

export const CHAT_MAX_LENGTH = 120;
/** How long a chat bubble stays on screen before it fades out (ms). */
export const CHAT_SHOW_MS = 10000;

/** A message as the room sends it to every player. */
export interface ChatEvent {
  seat: number;
  name: string;
  text: string;
}

/** Tidies typed chat: single spaces, trimmed, and at most CHAT_MAX_LENGTH characters. */
export function cleanChatText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH);
}
