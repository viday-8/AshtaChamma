import { XP_PER_LEVEL, levelOf, xpIntoLevel } from '../game/xp';
import { t } from '../i18n';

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
