/**
 * The online room this device is playing in right now. It is written when a player enters a room and erased
 * when they leave on purpose (Home, Leave room), when the game ends, or when the room closes. If the page is
 * closed or the app is switched away without leaving, it is still here on the next visit, so the home screen
 * can offer "Continue your game". The seat token itself is kept by transport.ts (rememberRoomToken).
 */
const KEY = 'chintapikkala.activeRoom';
/** A room nobody has been in for this long is gone (the server closes idle rooms much sooner). */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export function rememberActiveRoom(roomId: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ roomId, at: Date.now() }));
  } catch {
    // Storage disabled: no prompt will be offered.
  }
}

export function forgetActiveRoom(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}

export function recallActiveRoom(): string | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { roomId?: unknown; at?: unknown };
    if (typeof v.roomId !== 'string' || typeof v.at !== 'number' || Date.now() - v.at > MAX_AGE_MS) {
      forgetActiveRoom();
      return null;
    }
    return v.roomId;
  } catch {
    return null;
  }
}
