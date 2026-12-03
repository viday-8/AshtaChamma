import { flushSync } from 'react-dom';

/**
 * Runs a screen change inside a View Transition, so the board can grow from its setup size
 * to its game size. Where the browser has no View Transitions, or the user prefers reduced
 * motion, the change happens at once.
 */
export function withViewTransition(update: () => void): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduce) {
    update();
    return;
  }
  doc.startViewTransition(() => flushSync(update));
}

/** Pause that lets the setup controls slide away before the screen changes. */
export const SETUP_EXIT_MS = 420;
/** Pause that lets the game's seats and menu fade out before the screen changes. */
export const GAME_EXIT_MS = 420;
