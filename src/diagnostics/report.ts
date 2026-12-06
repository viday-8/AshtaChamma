import { API_BASE } from '../net/apiBase';
import type { BugReport, EventValue, SuggestionCategory } from '../net/telemetryTypes';
import { getLanguage } from '../i18n';
import { deviceKind } from './analytics';
import { currentSnapshot, lastSteps, REPORT_STEPS } from './stepLog';

/** Where the person is, so a report says which screen it came from. Set by the App and the game screen. */
const context: { screen: string; mode: string } = { screen: 'home', mode: '' };

export function setReportContext(patch: Partial<typeof context>): void {
  Object.assign(context, patch);
}

export const APP_VERSION: string = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? '0.1.0';

function environment(): Record<string, EventValue> {
  const theme = typeof document === 'undefined' ? '' : (document.documentElement.dataset.theme ?? 'chalkboard');
  return {
    version: APP_VERSION,
    language: getLanguage(),
    theme,
    device: deviceKind(),
    viewport: typeof window === 'undefined' ? '' : `${window.innerWidth}x${window.innerHeight}`,
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
    screen: context.screen,
    mode: context.mode,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    timeZone: typeof Intl === 'undefined' ? '' : Intl.DateTimeFormat().resolvedOptions().timeZone,
    sentAt: new Date().toISOString(),
  };
}

/** What a report will contain: the person's words, the last 20 steps, the game as it was, and the device. */
export function buildReport(issue: string): BugReport {
  const snapshot = currentSnapshot();
  return { issue: issue.trim(), steps: lastSteps(REPORT_STEPS), ...(snapshot ? { snapshot } : {}), env: environment() };
}

export type SendResult = { ok: true } | { ok: false; error: string };

async function post(path: string, body: unknown): Promise<SendResult> {
  if (!API_BASE) return { ok: false, error: 'This build has no server address, so the message cannot be sent.' };
  try {
    const res = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (res.ok) return { ok: true };
    const detail = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: detail?.error ?? 'The server could not take that. Please try again.' };
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  }
}

export function sendReport(report: BugReport): Promise<SendResult> {
  return post('/api/report', report);
}

export function sendSuggestion(text: string, category: SuggestionCategory): Promise<SendResult> {
  return post('/api/suggestion', { text: text.trim(), category });
}
