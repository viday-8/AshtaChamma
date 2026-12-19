import { useSyncExternalStore } from 'react';
import { API_BASE } from '../net/apiBase';
import { NO_SITE_THEME, cleanSiteTheme, isSiteThemeId, themeForEveryone, type SiteThemeId, type SiteThemeState } from '../net/siteTheme';
import { adminFetch, getAdminSession } from '../admin/session';

/**
 * The site theme the admin switched on. Players get it only when the admin published it; the admin always sees
 * their own choice (a preview while it is not published). It is drawn by the CSS keyed on html[data-site-theme].
 */
const CACHE_KEY = 'ashtachamma.siteTheme';
let current: SiteThemeId | null = readCache();
const listeners = new Set<() => void>();

function readCache(): SiteThemeId | null {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(CACHE_KEY) : null;
    return isSiteThemeId(v) ? v : null;
  } catch {
    return null;
  }
}

function paint(): void {
  if (typeof document === 'undefined') return;
  if (current) document.documentElement.dataset.siteTheme = current;
  else delete document.documentElement.dataset.siteTheme;
}

function apply(next: SiteThemeId | null, everyone: boolean): void {
  if (everyone) {
    // Remembered only when everyone gets it, so an admin's private preview never reaches the next visitor on a shared device.
    try {
      if (next) localStorage.setItem(CACHE_KEY, next);
      else localStorage.removeItem(CACHE_KEY);
    } catch {
      // Storage may be blocked: the theme still applies for this visit.
    }
  }
  if (next === current) return;
  current = next;
  paint();
  listeners.forEach((l) => l());
}

export function getSiteTheme(): SiteThemeId | null {
  return current;
}

export function useSiteTheme(): SiteThemeId | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => null,
  );
}

/** Asks the server which theme to show. A failure keeps what is already shown. */
export async function loadSiteTheme(): Promise<void> {
  if (typeof fetch === 'undefined' || import.meta.env.MODE === 'test') return;
  try {
    if (getAdminSession()) {
      const res = await adminFetch<SiteThemeState>('/api/admin/site-theme');
      if (res.ok) {
        const state = cleanSiteTheme(res.data);
        apply(state.theme, themeForEveryone(state) !== null || state.theme === null);
        return;
      }
    }
    const res = await fetch(`${API_BASE}/api/site-theme`);
    if (!res.ok) return;
    const data = (await res.json()) as { theme?: unknown };
    apply(isSiteThemeId(data.theme) ? data.theme : null, true);
  } catch {
    // Offline: the last theme stays.
  }
}

/** Shows a theme on this screen only, without saving it or telling anyone (the admin's preview). */
export function previewSiteTheme(id: SiteThemeId | null): void {
  apply(id, false);
}

/** The admin changed the setting: show it at once (the page does not wait for the next check). */
export function showSiteThemeNow(state: SiteThemeState): void {
  apply(state.theme, themeForEveryone(state) !== null || state.theme === null);
}

export { NO_SITE_THEME };
paint();
