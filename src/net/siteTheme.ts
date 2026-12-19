/**
 * Site themes: custom looks the admin can switch on for the whole game. They are not the colour palettes in
 * Settings (those stay each player's own choice). The admin picks one and decides who sees it:
 * everyone (published) or only the admin (a preview).
 */
export type SiteThemeId = 'doomsday';

export interface SiteThemeInfo {
  id: SiteThemeId;
  label: string;
  blurb: string;
  /** Swatches for the picker card. */
  swatches: string[];
}

export const SITE_THEMES: SiteThemeInfo[] = [
  {
    id: 'doomsday',
    label: 'Avengers: Doomsday',
    blurb: 'Latveria green and black, Doom\u2019s silver mask and gold trim, drifting green embers, lightning and a dark throne-room board.',
    swatches: ['#050a08', '#1f6b45', '#3dff9a', '#c9d3cc', '#c9a24a'],
  },
];

/** What the server keeps: the chosen theme (or none) and whether everyone sees it. */
export interface SiteThemeState {
  theme: SiteThemeId | null;
  published: boolean;
}

export const NO_SITE_THEME: SiteThemeState = { theme: null, published: false };

export function isSiteThemeId(value: unknown): value is SiteThemeId {
  return typeof value === 'string' && SITE_THEMES.some((t) => t.id === value);
}

/** Cleans whatever arrives (from storage or from a request) into a valid state. */
export function cleanSiteTheme(raw: unknown): SiteThemeState {
  const r = (raw ?? {}) as Record<string, unknown>;
  const theme = isSiteThemeId(r.theme) ? r.theme : null;
  return { theme, published: theme !== null && r.published === true };
}

/** The theme every player gets: only when the admin has chosen one AND published it. */
export function themeForEveryone(state: SiteThemeState): SiteThemeId | null {
  return state.theme && state.published ? state.theme : null;
}
