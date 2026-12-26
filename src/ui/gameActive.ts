/**
 * Whether a game is being played on this screen right now. The "new version, reload" notice stays out of the way
 * while it is true (a reload in the middle of a game would drop the player out of their turn), and shows once the game is over or left.
 */
let active = false;
const listeners = new Set<() => void>();

export function setGameActive(on: boolean): void {
  if (active === on) return;
  active = on;
  listeners.forEach((l) => l());
}

export const gameActive = {
  subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  snapshot: (): boolean => active,
};
