import { XP_PER_LEVEL, levelOf, xpIntoLevel } from '../game/xp';
import type { ReactNode } from 'react';
import { t } from '../i18n';
import { useAccount } from '../account/account';
import { useSession } from '../admin/session';

/** The player's level and how far they are to the next one. 50 XP is one level. */
export function LevelBar({ xp, detail = false }: { xp: number; detail?: boolean }) {
  const into = xpIntoLevel(xp);
  return (
    <div className="level-bar" role="group" aria-label={t('Level {n}', { n: levelOf(xp) })}>
      <span className="level-badge">{t('Level {n}', { n: levelOf(xp) })}</span>
      <span className="level-track" aria-hidden="true"><i style={{ width: `${(into / XP_PER_LEVEL) * 100}%` }} /></span>
      <small>{detail ? t('{xp} XP · {left} to level {next}', { xp, left: XP_PER_LEVEL - into, next: levelOf(xp) + 1 }) : `${into}/${XP_PER_LEVEL}`}</small>
    </div>
  );
}

/** A round progress ring around a picture: how far the player is through their current level. Optionally a small level number. */
export function XpRing({ xp, level = false, children }: { xp: number; level?: boolean; children: ReactNode }) {
  return (
    <span className="xp-ring" style={{ '--p': xpIntoLevel(xp) / XP_PER_LEVEL } as React.CSSProperties} title={`${t('Level {n}', { n: levelOf(xp) })} · ${xpIntoLevel(xp)}/${XP_PER_LEVEL} XP`}>
      {children}
      {level && <b className="xp-badge">{levelOf(xp)}</b>}
    </span>
  );
}

/** The level number on the phone menu button (the picture itself lives in that menu on phones). Signed-in players only. */
export function LevelDot() {
  const session = useSession();
  const account = useAccount();
  if (!session || !account || account.role === 'admin') return null;
  return <b className="level-dot" aria-label={t('Level {n}', { n: levelOf(account.xp ?? 0) })}>{levelOf(account.xp ?? 0)}</b>;
}
