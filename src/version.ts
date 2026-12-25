declare const __APP_VERSION__: string;

/** The game's version, from package.json (set by Vite). Bump it there for every fix or feature. */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
