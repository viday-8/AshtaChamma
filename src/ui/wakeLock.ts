import { useEffect } from 'react';

/**
 * Keeps the screen from dimming and locking while a game is on (the Screen Wake Lock API).
 * Works in Chrome, Edge and Samsung Internet on Android, and in Safari on iPhone and iPad from iOS 16.4
 * (in a Home Screen app from iOS 18.4). Where it is missing the request is skipped quietly.
 * The browser drops the lock whenever the page is hidden, so it is asked for again when the page returns.
 */
interface Sentinel {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', cb: () => void): void;
}
interface WakeLockApi {
  request(type: 'screen'): Promise<Sentinel>;
}

export function wakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !wakeLockSupported()) return;
    const api = (navigator as unknown as { wakeLock: WakeLockApi }).wakeLock;
    let sentinel: Sentinel | null = null;
    let stopped = false;

    const acquire = async () => {
      if (stopped || document.visibilityState !== 'visible' || (sentinel && !sentinel.released)) return;
      try {
        sentinel = await api.request('screen');
        // Stopped while the request was pending: let go at once.
        if (stopped) void sentinel.release().catch(() => undefined);
      } catch {
        // Refused (low battery, or the browser wants a tap first): try again on the next tap or when the page returns.
        sentinel = null;
      }
    };

    const onVisible = () => void acquire();
    document.addEventListener('visibilitychange', onVisible);
    // iPhone and some browsers only grant the lock after a touch: the first tap or key press asks again.
    window.addEventListener('pointerdown', onVisible);
    window.addEventListener('keydown', onVisible);
    void acquire();

    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pointerdown', onVisible);
      window.removeEventListener('keydown', onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}
