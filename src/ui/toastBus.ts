/**
 * Short messages that tell the person something happened: "Signed in", "Signed out". Anything can call
 * notify(); the ToastHost in the App shows it for a few seconds. (No React here, so account code can use it.)
 */
export interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'info' | 'error';
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
export const TOAST_MS = 3200;

function emit(): void {
  listeners.forEach((l) => l());
}

export function notify(text: string, kind: Toast['kind'] = 'ok'): void {
  const toast: Toast = { id: nextId++, text, kind };
  // Only the latest few stay on screen, so a burst of messages cannot pile up.
  toasts = [...toasts.slice(-2), toast];
  emit();
  // A long message stays long enough to read.
  setTimeout(() => dismissToast(toast.id), Math.max(TOAST_MS, Math.min(9000, text.length * 70)));
}

export function dismissToast(id: number): void {
  const before = toasts.length;
  toasts = toasts.filter((t) => t.id !== id);
  if (toasts.length !== before) emit();
}

export function getToasts(): Toast[] {
  return toasts;
}

export function subscribeToasts(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** For tests: forget every message. */
export function clearToasts(): void {
  toasts = [];
  emit();
}
