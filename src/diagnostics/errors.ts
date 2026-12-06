import { track } from './analytics';
import { recordStep } from './stepLog';

/**
 * Catches errors that happen outside the screens (a failed timer, a rejected promise), keeps them
 * as steps for a bug report, and counts them for the dashboard. Only the error's short message is
 * sent, never the page contents.
 */
let installed = false;
const seen = new Map<string, number>();

function note(message: string, source: string): void {
  const short = message.replace(/\s+/g, ' ').slice(0, 150) || 'Unknown error';
  recordStep('error', `${source}: ${short}`);
  // The same message is counted at most once every 10 seconds, so a loop cannot flood the counts.
  const now = Date.now();
  if (now - (seen.get(short) ?? 0) < 10_000) return;
  seen.set(short, now);
  track('error', { message: short, source });
}

export function installErrorReporting(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => note(e.message || String(e.error ?? ''), 'window'));
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason instanceof Error ? e.reason.message : String(e.reason ?? '');
    note(reason, 'promise');
  });
}
