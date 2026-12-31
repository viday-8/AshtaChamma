import { MAX_TARGET_POINTS, MIN_TARGET_POINTS, TARGET_PRESETS, cleanTargetPoints } from '../game/points';
import { t } from '../i18n';
import { TimerPicker, timerOf, type TimerChoice } from './TimerPicker';

export type GameMode = 'standard' | 'timer' | 'target';

/** What the player picked for the game mode (the three tabs), with the settings of each. */
export interface ModeChoice {
  mode: GameMode;
  /** Timer mode: the time (required). */
  timer: TimerChoice;
  /** Target mode: the points to reach. */
  target: { preset: number | 'custom'; text: string };
}

export const DEFAULT_MODE: ModeChoice = {
  mode: 'standard',
  timer: { preset: 30, text: '' },
  target: { preset: 200, text: '' },
};

/** The settings to send, and what is wrong with them (Start stays off until it is fixed). */
export function modeSetupOf(c: ModeChoice): { timerMinutes: number | null; targetPoints: number | null; problem: string | null } {
  if (c.mode === 'standard') return { timerMinutes: null, targetPoints: null, problem: null };
  if (c.mode === 'timer') {
    const r = timerOf(c.timer);
    return { timerMinutes: r.minutes, targetPoints: null, problem: r.problem ?? (r.minutes === null ? t('Choose how long the game lasts.') : null) };
  }
  const points = c.target.preset === 'custom' ? cleanTargetPoints(c.target.text) : c.target.preset;
  // A target game has no timer: it ends when someone reaches the points.
  return {
    timerMinutes: null,
    targetPoints: points,
    problem: points === null ? t('A target is at least {n} points.', { n: MIN_TARGET_POINTS }) : null,
  };
}

const TABS: { id: GameMode; label: string }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'timer', label: 'Timer' },
  { id: 'target', label: 'Target' },
];

/** The three game modes as tabs. Picking one shows only its own settings. */
export function ModePicker({ value, onChange }: { value: ModeChoice; onChange: (next: ModeChoice) => void }) {
  const set = (patch: Partial<ModeChoice>) => onChange({ ...value, ...patch });
  const { problem } = modeSetupOf(value);
  return (
    <div className="mode-picker">
      <div className="mode-tabs" role="tablist" aria-label={t('Game mode')}>
        {TABS.map((tab) => (
          <button key={tab.id} type="button" role="tab" aria-selected={value.mode === tab.id} className={value.mode === tab.id ? 'is-on' : undefined} onClick={() => set({ mode: tab.id })}>
            {t(tab.label)}
          </button>
        ))}
      </div>
      <div className="mode-settings" key={value.mode}>
        {value.mode === 'standard' && <p className="mode-blurb">{t('Bring all your coins to the centre. The first to finish wins.')}</p>}
        {value.mode === 'timer' && (
          <TimerPicker value={value.timer} onChange={(timer) => set({ timer })} compact allowNone={false} label={t('Game time')} />
        )}
        {value.mode === 'target' && (
          <div className="timer-picker is-compact" role="group" aria-label={t('Target points')}>
              <span className="timer-label">🎯 {t('Target points')}</span>
              <div className="timer-options">
                {TARGET_PRESETS.map((n) => (
                  <button key={n} type="button" className={`theme-chip${value.target.preset === n ? ' is-on' : ''}`} aria-pressed={value.target.preset === n} onClick={() => set({ target: { preset: n, text: '' } })}>{n}</button>
                ))}
                <button type="button" className={`theme-chip${value.target.preset === 'custom' ? ' is-on' : ''}`} aria-pressed={value.target.preset === 'custom'} onClick={() => set({ target: { preset: 'custom', text: value.target.text } })}>{t('Custom')}</button>
              </div>
              {value.target.preset === 'custom' && (
                <label className="timer-custom">
                  <input type="text" inputMode="numeric" aria-label={t('Points')} value={value.target.text} maxLength={4} placeholder="200" autoFocus
                    onChange={(e) => set({ target: { preset: 'custom', text: e.target.value.replace(/[^0-9]/g, '') } })} />
                  <span>{t('points ({n} to {m})', { n: MIN_TARGET_POINTS, m: MAX_TARGET_POINTS })}</span>
                </label>
              )}
          </div>
        )}
        {problem && value.mode === 'target' && cleanTargetPoints(value.target.preset === 'custom' ? value.target.text : value.target.preset) === null && <p role="alert" className="online-error">{problem}</p>}
      </div>
    </div>
  );
}
