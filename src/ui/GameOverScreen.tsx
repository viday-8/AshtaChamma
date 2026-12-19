import { useState, type CSSProperties } from 'react';
import { buildShareLines, shareResult } from './shareCard';
import { t } from '../i18n';
import type { GameAwards } from '../game/awards';
import type { BadgeId } from '../game/types';
import { BadgeStars } from './BadgeStars';
import { CoinIcon } from './Coins';

export interface PodiumSeat {
  seat: number;
  name: string;
  color: string;
  centre: number;
  kills: number;
  /** Badges this player earned in the game. */
  badges?: BadgeId[];
  /** Online bet games: the coins this player won (only the first finishers win). */
  coins?: number;
}

interface GameOverScreenProps {
  /** Every seat, in finishing order (1st first). The seat left last is last. */
  placings: PodiumSeat[];
  awards?: GameAwards;
  /** Play again with the same players (pass and play only). */
  onRematch?: () => void;
  /** Opens the replay of the game (when there is one to watch). */
  onReplay?: () => void;
  /** Online: how many have voted to play again. Once you have voted, the button waits for the others. */
  rematch?: { voted: boolean; votes: number; needed: number };
  onNewGame: () => void;
  onHome: () => void;
}

const CROWN_COLOURS = ['#f2c14e', '#cfd8e3', '#d08a4e'];
const CONFETTI_COLOURS = ['#f2c14e', '#e9b949', '#ffffff', '#d8362a', '#3b82c4', '#2e9e5b', '#e0763a'];
const CONFETTI_COUNT = 36;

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
export function GameOverScreen({ placings, awards, onRematch, rematch, onReplay, onNewGame, onHome }: GameOverScreenProps) {
  const winner = placings[0];
  const [shareNote, setShareNote] = useState<string | null>(null);
  const share = async () => {
    const result = await shareResult(buildShareLines(placings, awards));
    setShareNote(result === 'saved' ? t('Picture saved') : result === 'shared' ? t('Shared') : null);
    if (result !== 'failed') setTimeout(() => setShareNote(null), 2500);
  };
  const confetti = Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
    left: (i * 37) % 100,
    delay: ((i * 13) % 40) / 10,
    duration: 3.2 + ((i * 7) % 20) / 10,
    colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
    drift: ((i * 29) % 60) - 30,
  }));

  return (
    <div className="overlay podium-overlay" role="dialog" aria-modal="true" aria-labelledby="over-title">
      <div className="podium-confetti" aria-hidden="true">
        {confetti.map((c, i) => (
          <span
            key={i}
            className="podium-piece"
            style={{
              left: `${c.left}%`,
              background: c.colour,
              animationDelay: `${c.delay}s`,
              animationDuration: `${c.duration}s`,
              '--drift': `${c.drift}px`,
            } as CSSProperties}
          />
        ))}
      </div>

      <div className="overlay-card podium-card">
        <p className="podium-kicker">{t('Game over')}</p>
        <h2 id="over-title" className="podium-title" style={{ color: winner?.color }}>
          {winner ? t('{name} wins!', { name: winner.name }) : t('Game over')}
        </h2>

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
                </span>
                <span className="podium-stats">{t('Centre')} {p.centre} · {t('Kills')} {p.kills}</span>
                {p.coins ? <span className="podium-coins">+{p.coins.toLocaleString()} <CoinIcon size={14} /></span> : null}
                {p.badges && p.badges.length > 0 && (
                  <span className="podium-badges">
                    <BadgeStars badges={p.badges} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>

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
