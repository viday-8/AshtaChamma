import { useEffect, useRef, useState } from 'react';
import vidhiLogo from '../assets/v-logo.png';
import { POINT_RULES, modeOf, targetOf, timeLimitMs } from '../game/points';
import type { GameState } from '../game/types';
import { t } from '../i18n';

/** What the mode is, in one or two short lines. */
export function modeBlurb(config: GameState['config']): { title: string; lines: string[] } {
  const mode = modeOf(config);
  const target = targetOf(config);
  const limit = timeLimitMs(config);
  if (mode === 'timer') {
    return {
      title: t('Timer · {n} min', { n: Math.round((limit ?? 0) / 60000) }),
      lines: [t('Earn game points. When time is up, the most points wins.')],
    };
  }
  if (mode === 'target') {
    return {
      title: t('Target · {n} points', { n: target ?? 0 }),
      lines: [
        t('The first player to reach {n} points wins.', { n: target ?? 0 }),
        ...(limit ? [t('If {n} min run out first, the most points wins.', { n: Math.round(limit / 60000) })] : []),
      ],
    };
  }
  return { title: t('Standard'), lines: [t('Bring all your coins to the centre. The first to finish wins.')] };
}

/**
 * The box that opens every game: Vidhi, the game mentor, says which mode this is. Every player taps Ready (bots are ready already),
 * then 3-2-1, then play starts. The game itself ignores moves until then (see READY in the engine).
 */
export function StartBriefing({
  state, mode, mySeat, spectating, offset, guest, onSignIn, onReady,
}: {
  state: GameState;
  mode: 'local' | 'online';
  mySeat: number | null;
  spectating?: boolean;
  offset: { current: number };
  guest?: boolean;
  onSignIn?: () => void;
  onReady: (seat: number) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [gone, setGone] = useState(false);
  const wanted = useRef(false);
  const ready = state.readySeats ?? [];
  const startsAt = state.startsAt;
  useEffect(() => {
    if (gone) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [gone]);
  // Another player's tap can make mine stale: tap again for me until the room has it.
  useEffect(() => {
    if (mode === 'online' && mySeat !== null && wanted.current && !ready.includes(mySeat) && startsAt === undefined) onReady(mySeat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.version]);
  const left = startsAt === undefined ? null : startsAt - (now + offset.current);
  useEffect(() => {
    if (left !== null && left < -500) setGone(true);
  }, [left]);
  if (gone || !state.readySeats) return null;

  const { title, lines } = modeBlurb(state.config);
  const scored = modeOf(state.config) !== 'standard';
  const humans = state.config.seats.filter((s) => s.kind === 'human');
  const counting = left !== null;
  const n = left === null ? null : left > 2100 ? 3 : left > 1050 ? 2 : left > 0 ? 1 : 0;

  return (
    <div className="overlay briefing-overlay" role="dialog" aria-modal="true" {...(counting ? { 'aria-label': t('Starting') } : { 'aria-labelledby': 'briefing-title' })}>
      <div className="overlay-card briefing-card">
        {counting ? (
          <div className="briefing-count" role="timer" aria-live="assertive">
            <span key={n} className="briefing-num">{n === 0 ? t('Go!') : n}</span>
          </div>
        ) : (
          <>
            <header className="briefing-head">
              <img className="briefing-avatar" src={vidhiLogo} alt="" />
              <div>
                <h2 id="briefing-title">{t("Hi, I'm Vidhi, your game mentor.")}</h2>
                <p className="briefing-mode">{title}</p>
              </div>
            </header>
            <div className="briefing-body">
              {lines.map((l) => <p key={l}>{l}</p>)}
              {scored && (
                <p className="briefing-points">
                  {t('Points: step +{a} · coin out +{b} · kill +{c} and its steps · pivot +{d} · centre +{e}', { a: POINT_RULES.step, b: POINT_RULES.draw, c: POINT_RULES.kill, d: POINT_RULES.pivot, e: POINT_RULES.centre })}
                </p>
              )}
            </div>
            <ul className="briefing-players" aria-label={t('Players')}>
              {humans.map((s) => {
                const done = ready.includes(s.seat);
                const canTap = !spectating && !done && (mode === 'local' || s.seat === mySeat);
                return (
                  <li key={s.seat} className={done ? 'is-ready' : undefined}>
                    <span className="briefing-name">{s.name}</span>
                    {done ? <b className="briefing-ok">✓ {t('Ready')}</b>
                      : canTap ? <button type="button" className="btn-primary" onClick={() => { wanted.current = true; onReady(s.seat); }}>{t('Ready')}</button>
                      : <span className="briefing-wait">{t('Waiting…')}</span>}
                  </li>
                );
              })}
            </ul>
            {guest && onSignIn && (
              <button type="button" className="btn-glass briefing-signin" onClick={onSignIn}>{t('Sign in to save your progress')}</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
