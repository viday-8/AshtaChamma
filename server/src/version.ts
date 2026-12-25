import pkg from '../../package.json';

/** The version this server is deployed with (package.json). Pages older than this ask the player to reload. */
export const SERVER_VERSION: string = pkg.version;
