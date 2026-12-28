/** Each level has its own colour, so a player's level can be told at a glance. The colours repeat every ten levels. */
const TONES = ['#46d17b', '#35c4d6', '#4f8dff', '#8b6cff', '#c75bff', '#ff5fa8', '#ff6b57', '#ff9a3d', '#f2c14e', '#b7d94a'];
export const levelTone = (level: number): string => TONES[(Math.max(1, Math.floor(level)) - 1) % TONES.length];
