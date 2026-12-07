/**
 * Lets a menu deep inside a screen ask the App to open a screen, without passing a callback through
 * every component. The App listens with onGoTo().
 */
export type GoToTarget = 'login' | 'admin' | 'profile' | 'reactions';

type Listener = (target: GoToTarget) => void;
const listeners = new Set<Listener>();

export function goTo(target: GoToTarget): void {
  listeners.forEach((l) => l(target));
}

export function onGoTo(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
