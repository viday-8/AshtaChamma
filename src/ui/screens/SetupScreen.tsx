import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Board, type BoardSeat } from '../Board';
import { SEAT_COLORS, SEAT_SIDES, validateSetup, type SeatCount, type SetupRequest } from '../../game/playerConfig';
import { loadProfiles } from '../../persist/store';
import { SETUP_EXIT_MS } from '../viewTransition';

export interface SetupScreenProps {
  defaultTestMode: boolean;
  onStart: (request: SetupRequest, testMode: boolean) => void;
  onBack: () => void;
  mode?: 'standard' | 'team';
  submitLabel?: string;
}

/** Bots always play the strategic mix (see botEngine). There is no level to pick. */
const BOT_LEVEL = 'mixed' as const;

/**
 * The setup is the game board itself, with the seats around it. Start game slides the controls
 * away, and the board grows into the game (see withViewTransition in App).
 */
export function SetupScreen({
  defaultTestMode,
  onStart,
  onBack,
  mode = 'standard',
  submitLabel = 'Start game',
}: SetupScreenProps) {
  const [totalSeats, setTotalSeats] = useState<SeatCount>(2);
  const [humanCount, setHumanCount] = useState(1);
  const [names, setNames] = useState<string[]>(['', '', '', '']);
  const [teamMode, setTeamMode] = useState(mode === 'team');
  const [profiles] = useState(() => loadProfiles());
  const [exiting, setExiting] = useState(false);
  /** True for a moment after the setup opens, so the controls slide back into place. */
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setEntering(false), 720);
    return () => clearTimeout(t);
  }, []);
  /** Seats that are being removed. They shrink out, and the rest keep their place and colour. */
  const [leaving, setLeaving] = useState(0);
  const prevSeats = useRef(totalSeats);
  useEffect(() => {
    const before = prevSeats.current;
    prevSeats.current = totalSeats;
    if (totalSeats >= before) return;
    setLeaving(before - totalSeats);
    const t = setTimeout(() => setLeaving(0), 260);
    return () => clearTimeout(t);
  }, [totalSeats]);

  const humans = Math.min(humanCount, totalSeats);
  const request: SetupRequest = { totalSeats, humanCount: humans, names, botLevel: BOT_LEVEL, teamMode };
  const problems = validateSetup(request);
  const rendered = totalSeats + leaving;
  const layout = SEAT_SIDES[rendered as SeatCount];
  const boardSeats: BoardSeat[] = SEAT_SIDES[totalSeats].map((side, seat) => ({
    seat,
    name: (names[seat] ?? '').trim() || (seat < humans ? `Player ${seat + 1}` : `Bot ${seat + 1}`),
    side,
  }));

  const setSeatCount = (n: SeatCount) => {
    setTotalSeats(n);
    setHumanCount((h) => Math.min(h, n));
  };

  const launch = () => {
    if (exiting) return;
    const payload = { ...request, names: names.slice(0, humans) };
    setExiting(true);
    setTimeout(() => onStart(payload, defaultTestMode), SETUP_EXIT_MS);
  };

  return (
    <main className="setup-page">
      <header className={`setup-head${exiting ? ' is-exiting' : ''}`}>
        <button type="button" className="setup-back" onClick={onBack} aria-label="Back to home">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <h1 className="setup-title">Set the table</h1>
      </header>

      <section className={`table-box${exiting ? ' exiting' : ''}${entering ? ' entering' : ''}`} aria-label="Table">
        <div className="tb-top">
          <div className="segmented mini" role="group" aria-label="Game type">
            <button type="button" aria-pressed={!teamMode} onClick={() => setTeamMode(false)}>Standard</button>
            <button type="button" aria-pressed={teamMode} onClick={() => setTeamMode(true)}>Team Up</button>
          </div>
          <div className="mini-stepper" role="group" aria-label="Seats">
            <button type="button" aria-label="Fewer seats" disabled={totalSeats <= 2} onClick={() => setSeatCount((totalSeats - 1) as SeatCount)}>−</button>
            <output className="stepper-out" aria-label="Total seats">{totalSeats} seats</output>
            <button type="button" aria-label="More seats" disabled={totalSeats >= 4} onClick={() => setSeatCount((totalSeats + 1) as SeatCount)}>+</button>
          </div>
          <div className="mini-stepper" role="group" aria-label="Players">
            <button type="button" aria-label="Remove a player" disabled={humans <= 1} onClick={() => setHumanCount(Math.max(1, humans - 1))}>−</button>
            <output className="stepper-out" aria-label="Human players">{humans} player{humans === 1 ? '' : 's'}</output>
            <button type="button" aria-label="Add a player" disabled={humans >= totalSeats} onClick={() => setHumanCount(Math.min(totalSeats, humans + 1))}>+</button>
          </div>
        </div>

        <div className="tb-table">
          {/* The real game board, at setup size. Its name lets the board grow into the game. */}
          <div className="setup-board" style={{ viewTransitionName: 'game-board' } as CSSProperties}>
            <Board seats={boardSeats} coins={[]} />
          </div>

          {/* Seats keyed by position, so only a newly added seat pops in. */}
          {Array.from({ length: rendered }, (_, seat) => {
            const side = layout[seat];
            const isLeaving = seat >= totalSeats;
            const isBot = seat >= humans;
            const color = SEAT_COLORS[seat];
            const cls = `seat-chip pos-${side} ${isLeaving ? 'is-leaving' : isBot ? 'is-bot' : 'is-human'}`;
            if (isLeaving || isBot) {
              return (
                <div key={seat} className={cls} style={{ '--seat': color } as CSSProperties}>
                  <span className="seat-token">{seat + 1}</span>
                  <span className="seat-name">{isLeaving ? '' : 'Bot'}</span>
                </div>
              );
            }
            return (
              <div key={seat} className={cls} style={{ '--seat': color } as CSSProperties}>
                <span className="seat-token">{seat + 1}</span>
                <input
                  type="text"
                  className="seat-input"
                  list="profile-names"
                  maxLength={20}
                  value={names[seat]}
                  placeholder={`Player ${seat + 1}`}
                  aria-label={`Name for seat ${seat + 1}`}
                  onChange={(e) => setNames((prev) => prev.map((n, i) => (i === seat ? e.target.value : n)))}
                />
              </div>
            );
          })}
          <datalist id="profile-names">
            {profiles.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>

        {/* Status and Start game: over the middle of the board, never blurred */}
      <div className="board-core">
        <p className="dock-status" role={problems.length && !teamMode ? 'alert' : 'status'}>
          {teamMode
            ? 'Rules pending. Team Up cannot start yet.'
            : problems.length
              ? problems.join(' ')
              : `${totalSeats} seats · ${humans} human${humans === 1 ? '' : 's'} · ${totalSeats - humans} bot${totalSeats - humans === 1 ? '' : 's'}`}
        </p>
        <button
          type="button"
          className="btn-primary dock-start"
          disabled={(problems.length > 0 || teamMode) || exiting}
          onClick={launch}
        >
          {submitLabel}
        </button>
      </div>
      </section>
    </main>
  );
}
