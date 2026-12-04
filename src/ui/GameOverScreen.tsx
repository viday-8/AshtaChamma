import type { CSSProperties } from 'react';

export interface PodiumSeat {
  seat: number;
  name: string;
  color: string;
  centre: number;
  kills: number;
}

interface GameOverScreenProps {
  /** Every seat, in finishing order (1st first). The seat left last is last. */
  placings: PodiumSeat[];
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
export function GameOverScreen({ placings, onNewGame, onHome }: GameOverScreenProps) {
  const winner = placings[0];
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
        <p className="podium-kicker">Game over</p>
        <h2 id="over-title" className="podium-title" style={{ color: winner?.color }}>
          {winner ? `${winner.name} wins!` : 'Game over'}
        </h2>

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
                  {isLast && <small> · last</small>}
                </span>
                <span className="podium-stats">Centre {p.centre} · Kills {p.kills}</span>
              </li>
            );
          })}
        </ol>

        <div className="button-row">
          <button type="button" onClick={onNewGame}>New game</button>
          <button type="button" onClick={onHome}>Home</button>
        </div>
      </div>
    </div>
  );
}
