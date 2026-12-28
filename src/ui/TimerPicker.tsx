import { MAX_TIMER_MINUTES, MIN_TIMER_MINUTES, TIMER_PRESETS, cleanTimerMinutes } from '../game/points';
import { t } from '../i18n';

/** What the player chose: no timer (the default), one of the quick choices, or their own number of minutes. */
export interface TimerChoice {
  preset: number | null | 'custom';
  /** The typed minutes, when the choice is "Custom". */
  text: string;
}
export const NO_TIMER: TimerChoice = { preset: null, text: '' };

/** The minutes to set (null for no timer), and what is wrong with a typed value (the game cannot start until it is fixed). */
export function timerOf(choice: TimerChoice): { minutes: number | null; problem: string | null } {
  if (choice.preset === null) return { minutes: null, problem: null };
  if (choice.preset !== 'custom') return { minutes: choice.preset, problem: null };
  const minutes = cleanTimerMinutes(choice.text);
  return minutes === null
    ? { minutes: null, problem: t('A timer is at least {n} minutes.', { n: MIN_TIMER_MINUTES }) }
    : { minutes, problem: null };
}

/**
 * The optional game timer, shown while setting up a game. "No timer" is the default. With a timer, the game ends when time
 * is up and the player with the most game points wins.
 */
export function TimerPicker({ value, onChange, compact = false }: { value: TimerChoice; onChange: (next: TimerChoice) => void; compact?: boolean }) {
  const { problem } = timerOf(value);
  const choose = (preset: TimerChoice['preset']) => onChange({ preset, text: preset === 'custom' ? value.text : '' });
  const on = (p: TimerChoice['preset']) => value.preset === p;
  return (
    <div className={`timer-picker${compact ? ' is-compact' : ''}`} role="group" aria-label={t('Game timer (optional)')}>
      <span className="timer-label">⏱ {t('Timer')} <small>({t('optional')})</small></span>
      <div className="timer-options">
        <button type="button" className={`theme-chip${on(null) ? ' is-on' : ''}`} aria-pressed={on(null)} onClick={() => choose(null)}>{t('No timer')}</button>
        {TIMER_PRESETS.map((m) => (
          <button key={m} type="button" className={`theme-chip${on(m) ? ' is-on' : ''}`} aria-pressed={on(m)} onClick={() => choose(m)}>{t('{n} min', { n: m })}</button>
        ))}
        <button type="button" className={`theme-chip${on('custom') ? ' is-on' : ''}`} aria-pressed={on('custom')} onClick={() => choose('custom')}>{t('Custom')}</button>
      </div>
      {value.preset === 'custom' && (
        <label className="timer-custom">
          <input
            type="text"
            inputMode="numeric"
            aria-label={t('Minutes')}
            value={value.text}
            maxLength={3}
            placeholder={String(MIN_TIMER_MINUTES)}
            autoFocus
            onChange={(e) => onChange({ preset: 'custom', text: e.target.value.replace(/[^0-9]/g, '') })}
          />
          <span>{t('minutes (at least {n}, at most {m})', { n: MIN_TIMER_MINUTES, m: MAX_TIMER_MINUTES })}</span>
        </label>
      )}
      {problem && <p role="alert" className="online-error">{problem}</p>}
      {value.preset !== null && !problem && <small className="timer-help">{t('When time is up, the player with the most game points wins.')}</small>}
    </div>
  );
}
