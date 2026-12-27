import type { ReactNode } from 'react';
import { t } from '../i18n';

export type StatKind = 'home' | 'track' | 'centre' | 'kill' | 'death';

const LABEL: Record<StatKind, string> = { home: 'Home', track: 'Track', centre: 'Centre', kill: 'Kills', death: 'Deaths' };

/** Small drawn icons (no letters, so they read in every language). Each is a 16px glyph in the current text colour. */
const GLYPH: Record<StatKind, ReactNode> = {
  // A house: coins still at home.
  home: <path d="M2.5 8 8 3l5.5 5M4 7.2V13h3V9.5h2V13h3V7.2" />,
  // A winding path: coins on the track.
  track: <path d="M3 13c0-3 4-2 4-5s-3-2-3-5M13 3c0 3-4 2-4 5s3 2 3 5" strokeDasharray="0.1 2.4" strokeWidth="2.2" />,
  // A target: coins in the centre.
  centre: <><circle cx="8" cy="8" r="5.5" /><circle cx="8" cy="8" r="2.4" /></>,
  // Crossed swords: kills.
  kill: <path d="M3 3l7.5 7.5M13 3L5.5 10.5M3.5 12.5l2-2M12.5 12.5l-2-2M2.5 13.5l1.5-1.5M13.5 13.5 12 12" />,
  // A skull: deaths.
  death: <><path d="M3.5 8.2C3.5 5 5.4 3 8 3s4.5 2 4.5 5.2c0 1.2-.5 2-1.3 2.6V13H4.8v-2.2c-.8-.6-1.3-1.4-1.3-2.6Z" /><circle cx="6" cy="8" r="0.9" fill="currentColor" stroke="none" /><circle cx="10" cy="8" r="0.9" fill="currentColor" stroke="none" /></>,
};

export function StatIcon({ kind, n }: { kind: StatKind; n: number | string }) {
  const label = t(LABEL[kind]);
  return (
    <span className={`stat-icon stat-${kind}`} title={`${label}: ${n}`} role="img" aria-label={`${label} ${n}`}>
      <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{GLYPH[kind]}</svg>
      <b>{n}</b>
    </span>
  );
}
