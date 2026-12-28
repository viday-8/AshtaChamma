import { levelOf, xpIntoLevel, xpLevelSize } from '../game/xp';
import type { ReactNode } from 'react';
import { t } from '../i18n';
import { levelTone } from './levelTone';

/** The player's level and how far they are to the next one. Each level asks for a bit more XP (50, 65, 80 ...). */
export function LevelBar({ xp, detail = false }: { xp: number; detail?: boolean }) {
  const into = xpIntoLevel(xp);
  const size = xpLevelSize(xp);
  return (
    <div className="level-bar" style={{ '--tone': levelTone(levelOf(xp)) } as React.CSSProperties} role="group" aria-label={t('Level {n}', { n: levelOf(xp) })}>
      <span className="level-badge">{t('Level {n}', { n: levelOf(xp) })}</span>
      <span className="level-track" aria-hidden="true"><i style={{ width: `${(into / size) * 100}%` }} /></span>
      {detail && <small>{t('{n} XP to level {m}', { n: size - into, m: levelOf(xp) + 1 })}</small>}
    </div>
  );
}

/** A round progress ring around a picture: how far the player is through their current level. Optionally a small level number. */
export function XpRing({ xp, level = false, children }: { xp: number; level?: boolean; children: ReactNode }) {
  return (
    <span className="xp-ring" style={{ '--p': xpIntoLevel(xp) / xpLevelSize(xp), '--ring': levelTone(levelOf(xp)), '--tone': levelTone(levelOf(xp)) } as React.CSSProperties} title={`${t('Level {n}', { n: levelOf(xp) })} · ${xpIntoLevel(xp)}/${xpLevelSize(xp)} XP`}>
      {children}
      {level && <b className="xp-badge">{levelOf(xp)}</b>}
    </span>
  );
}
