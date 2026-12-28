import { useEffect, useState, type CSSProperties } from 'react';
import { buildShareLines, shareResult } from './shareCard';
import { t } from '../i18n';
import type { GameAwards } from '../game/awards';
import type { BadgeId } from '../game/types';
import { BadgeStars } from './BadgeStars';
import { CoinIcon } from './Coins';
import { StatIcon } from './StatIcon';
import { LevelBar } from './LevelBar';
import { LEVEL_UP_COINS, levelOf, xpIntoLevel, xpLevelSize, type XpItem } from '../game/xp';
import type { Quips } from '../game/quips';

export interface PodiumSeat {
  seat: number;
  name: string;
  color: string;
  centre: number;
  kills: number;
  /** How many of this player's coins were killed. */
  deaths?: number;
  /** Badges this player earned in the game. */
  badges?: BadgeId[];
  /** Online bet games: the coins this player won (only the first finishers win). */
  coins?: number;
  /** Online, signed-in players: the XP this game earned them. */
  xp?: number;
  /** A timed game: this player's game points at the end. */
  points?: number;
}

/** What the viewer earned, with the breakdown, and their XP before this game. */
export interface MyXp {
  total: number;
  items: XpItem[];
  before: number;
}

interface GameOverScreenProps {
  /** Every seat, in finishing order (1st first). The seat left last is last. */
  placings: PodiumSeat[];
  awards?: GameAwards;
  /** Funny lines for the winner and for the last place. */
  quips?: Quips;
  /** The viewer's own XP (signed-in, online). */
  myXp?: MyXp;
  /** Play again with the same players (pass and play only). */
  onRematch?: () => void;
  /** Opens the replay of the game (when there is one to watch). */
  onReplay?: () => void;
  /** Online: how many have voted to play again. Once you have voted, the button waits for the others. */
  rematch?: { voted: boolean; votes: number; needed: number };
  /** A guest who would have earned XP and coins: invite them to sign in to keep their progress. */
  /** Daily challenges this game just completed (with the coins they paid). */
  dailyDone?: { id: string; title: string; coins: number }[];
  guestHint?: boolean;
  onSignIn?: () => void;
  onNewGame: () => void;
  onHome: () => void;
}

const CROWN_COLOURS = ['#f2c14e', '#cfd8e3', '#d08a4e'];
const CONFETTI_COLOURS = ['#f2c14e', '#e9b949', '#ffffff', '#d8362a', '#3b82c4', '#2e9e5b', '#e0763a'];
const CONFETTI_COUNT = 36;
/** Some of the confetti are seeds and sparkles, not only paper. */
const CONFETTI_EMOJI = ['🌰', '✨', '🎉', '🌰', '⭐'];

/** A small crown with the place number on it. Gold, silver and bronze for the top three. */
function Crown({ place }: { place: number }) {
  const fill = CROWN_COLOURS[place - 1] ?? '#8a7d6a';
  return (
    <svg className="podium-crown-svg" viewBox="0 0 64 44" aria-hidden="true" focusable="false">
      <path d="M6 36 L2 12 L18 24 L32 4 L46 24 L62 12 L58 36 Z" fill={fill} stroke="#3a2a10" strokeWidth="2" strokeLinejoin="round" />
      <rect x="6" y="36" width="52" height="6" rx="2" fill={fill} stroke="#3a2a10" strokeWidth="2" />
      <circle cx="2" cy="12" r="3" fill="#fff6cf" />
      <circle cx="32" cy="4" r="3" fill="#fff6cf" />
      <circle cx="62" cy="12" r="3" fill="#fff6cf" />
    </svg>
  );
}

/**
 * The end of the game: the places, with a crown and number for each seat, shown one by one like a
 * podium. Pure CSS animation. Reduced motion shows the final places straight away.
 */
export function GameOverScreen({ placings, awards, quips, myXp, dailyDone, guestHint, onSignIn, onRematch, rematch, onReplay, onNewGame, onHome }: GameOverScreenProps) {
  const winner = placings[0];
  const [shareNote, setShareNote] = useState<string | null>(null);
  const share = async () => {
    const result = await shareResult(buildShareLines(placings, awards, { quip: quips?.share, roast: quips?.last ?? undefined }));
    setShareNote(result === 'saved' ? t('Picture saved') : result === 'shared' ? t('Shared') : null);
    if (result !== 'failed') setTimeout(() => setShareNote(null), 2500);
  };
  const confetti = Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
    left: (i * 37) % 100,
    delay: ((i * 13) % 40) / 10,
    duration: 3.2 + ((i * 7) % 20) / 10,
    colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
    drift: ((i * 29) % 60) - 30,
    emoji: i % 4 === 0 ? CONFETTI_EMOJI[(i / 4) % CONFETTI_EMOJI.length] : null,
  }));
  const after = myXp ? myXp.before + myXp.total : 0;
  const levelUp = !!myXp && myXp.total > 0 && levelOf(after) > levelOf(myXp.before);
  const lastPlace = placings.length > 1 ? placings[placings.length - 1] : undefined;

  return (
    <div className="overlay podium-overlay" role="dialog" aria-modal="true" aria-labelledby="over-title">
      <div className="podium-confetti" aria-hidden="true">
        {confetti.map((c, i) => (
          <span
            key={i}
            className={`podium-piece${c.emoji ? ' is-emoji' : ''}`}
            style={{
              left: `${c.left}%`,
              background: c.colour,
              animationDelay: `${c.delay}s`,
              animationDuration: `${c.duration}s`,
              '--drift': `${c.drift}px`,
            } as CSSProperties}
          >{c.emoji}</span>
        ))}
      </div>

      <div className="overlay-card podium-card">
        <div className="podium-trophy" aria-hidden="true">🏆</div>
        <p className="podium-kicker">{placings.some((p) => p.points !== undefined) ? t('Time is up! The most points wins…') : t('And the seeds go to…')}</p>
        <h2 id="over-title" className="podium-title" style={{ '--win': winner?.color } as CSSProperties}>
          {winner ? t('{name} wins!', { name: winner.name }) : t('Game over')}
        </h2>
        {quips?.winner && <p className="podium-quip">“{t(quips.winner)}”</p>}

        {winner && (winner.badges?.length ?? 0) > 0 && (
          <p className="podium-badges-line">
            {t(winner.badges!.length === 1 ? '{name} earned {n} badge' : '{name} earned {n} badges', { name: winner.name, n: winner.badges!.length })}
          </p>
        )}

        <ol className="podium-list">
          {placings.map((p, i) => {
            const place = i + 1;
            const isLast = place === placings.length && placings.length > 1;
            return (
              <li
                key={p.seat}
                className={`podium-row place-${Math.min(place, 4)}${place === 1 ? ' is-winner' : ''}`}
                style={{ '--seat': p.color, '--delay': `${0.35 + i * 0.28}s` } as CSSProperties}
              >
                <span className="podium-place">
                  <Crown place={place} />
                  <span className="podium-number" aria-label={`${place}${place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th'} place`}>
                    {place}
                  </span>
                </span>
                <span className="podium-avatar" aria-hidden="true">{p.name.trim().charAt(0).toUpperCase() || String(p.seat + 1)}</span>
                <span className="podium-name">
                  {p.name}
                  {isLast && <small> · {t('last')}</small>}
                  {p.points !== undefined && <small className="podium-points"> · ⭐ {p.points.toLocaleString()} {t('pts')}</small>}
                </span>
                {(p.xp || p.coins) ? (
                  <span className="podium-gain">
                    {p.xp ? <span className="podium-xp" style={{ '--xd': `${0.9 + i * 0.28}s` } as CSSProperties}>+{p.xp} XP</span> : null}
                    {p.coins ? <span className="podium-coins">+{p.coins.toLocaleString()} <CoinIcon size={14} /></span> : null}
                  </span>
                ) : null}
                <span className="podium-stats"><StatIcon kind="centre" n={p.centre} /><StatIcon kind="kill" n={p.kills} /><StatIcon kind="death" n={p.deaths ?? 0} /></span>
                {p.badges && p.badges.length > 0 && (
                  <span className="podium-badges">
                    <BadgeStars badges={p.badges} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>

        {quips?.last && lastPlace && (
          <p className="podium-roast">😅 <b>{lastPlace.name}:</b> {t(quips.last)}</p>
        )}

        {dailyDone && dailyDone.length > 0 && (
          <ul className="daily-done" aria-label={t('Daily challenges')}>
            {dailyDone.map((d) => (
              <li key={d.id}><span>🎯 {t('Daily done: {title}', { title: t(d.title) })}</span><b>+{d.coins} <CoinIcon size={13} /></b></li>
            ))}
          </ul>
        )}

        {guestHint && (
          <p className="guest-save-hint">
            <span aria-hidden="true">💾</span> {t('Sign in to save your XP, level and coins.')}
            {onSignIn && <button type="button" className="link-btn" onClick={onSignIn}>{t('Sign in')}</button>}
          </p>
        )}

        {myXp && myXp.total > 0 && (
          <section className="xp-panel" aria-label={t('Your XP')}>
            <p className="xp-total">+{myXp.total} XP</p>
            <LevelUp before={myXp.before} total={myXp.total} />
            {levelUp && <p className="xp-levelup">🎉 {t('Level up! You are now level {n}', { n: levelOf(after) })}<span className="xp-levelcoins">+{(LEVEL_UP_COINS * (levelOf(after) - levelOf(myXp!.before))).toLocaleString()} <CoinIcon size={14} /></span></p>}
            {myXp.items.length > 0 && <ul className="xp-items">
              {myXp.items.map((it) => (
                <li key={it.key}><span>{t(it.label)}{it.times ? ` ×${it.times}` : ''}</span><b>+{it.xp}</b></li>
              ))}
            </ul>}
          </section>
        )}

        {awards && awards.awards.length > 0 && (
          <ul className="award-list" aria-label="Awards">
            {awards.awards.map((a, i) => (
              <li key={a.key} className={`award award-${a.key}`} style={{ '--delay': `${0.35 + placings.length * 0.28 + i * 0.18}s` } as CSSProperties}>
                <span className="award-icon" aria-hidden="true">{a.key === 'killer' ? '⚔' : a.key === 'lucky' ? '★' : '☁'}</span>
                <span className="award-text">
                  <strong>{t(a.title)}</strong>
                  <small>{a.names.join(' & ')} · {a.value} {t(a.unit)}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
        {awards && <p className="award-total">{t('{throws} throws · {turns} turns', { throws: awards.totalThrows, turns: awards.turns })}</p>}
        {onReplay && (
          <button type="button" className="replay-link" onClick={onReplay}>{t('▶ Watch the replay')}</button>
        )}

        <div className="button-row">
          {onRematch && (
            <button type="button" className="podium-primary" onClick={onRematch} disabled={rematch?.voted}>
              {rematch?.voted ? t('Waiting {votes}/{needed}', { votes: rematch.votes, needed: rematch.needed }) : rematch && rematch.votes > 0 ? t('Rematch {votes}/{needed}', { votes: rematch.votes, needed: rematch.needed }) : t('Rematch')}
            </button>
          )}
          <button type="button" onClick={share}>{shareNote ?? t('Share')}</button>
          <button type="button" onClick={onNewGame}>{t('New game')}</button>
          <button type="button" onClick={onHome}>{t('Home')}</button>
        </div>
      </div>
    </div>
  );
}

/** The level bar filling from where the player was to where they are now. */
function LevelUp({ before, total }: { before: number; total: number }) {
  const [shown, setShown] = useState(before);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(before + total), 900);
    return () => window.clearTimeout(id);
  }, [before, total]);
  const crossed = levelOf(before + total) > levelOf(before);
  // A bar that passes a level fills up, and then shows the new level.
  return (
    <div className="xp-level">
      <LevelBar xp={shown} />
      {crossed && shown === before + total && <small className="xp-next">{t('{n} XP to level {m}', { n: xpLevelSize(shown) - xpIntoLevel(shown), m: levelOf(shown) + 1 })}</small>}
    </div>
  );
}
