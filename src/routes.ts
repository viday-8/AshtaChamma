/**
 * Every screen has its own web address, so refreshing a page (or opening a link, or using the browser's Back
 * button) stays on that page. The address and the screen name are matched here.
 */
export const ROUTES = {
  home: '/',
  setup: '/setup',
  teamup: '/team-up',
  teamchoice: '/team-up/choose',
  teamonline: '/team-up/online',
  online: '/online',
  lobby: '/online',
  preview: '/board',
  history: '/history',
  rules: '/rules',
  about: '/about',
  guide: '/how-to-play',
  practice: '/practice',
  login: '/login',
  admin: '/admin',
  reactions: '/reactions',
  profile: '/profile',
  settings: '/settings',
  game: '/game',
} as const;

export type RouteName = keyof typeof ROUTES;

/** Screens that need a live game or room behind them. They cannot be rebuilt from the address alone. */
export const NEEDS_GAME: readonly RouteName[] = ['game', 'lobby'];

function clean(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** The screen an address belongs to, or null if it is not one of ours. An online room address means the online screen. */
export function routeName(pathname: string): RouteName | null {
  const path = clean(pathname);
  if (path === '/online') return 'online';
  const found = (Object.keys(ROUTES) as RouteName[]).find((name) => name !== 'lobby' && ROUTES[name] === path);
  return found ?? null;
}

/** The address of a screen. A room (lobby or online game) keeps its code in the address so a refresh can rejoin it. */
export function pathFor(name: RouteName, room?: string | null): string {
  const base = ROUTES[name];
  return room && (name === 'lobby' || name === 'game' || name === 'online') ? `${base}?room=${encodeURIComponent(room)}` : base;
}
