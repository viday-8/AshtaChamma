import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Board, type BoardSeat } from '../Board';
import { NO_TIMER, TimerPicker, timerOf, type TimerChoice } from '../TimerPicker';
import { SEAT_COLORS, SEAT_SIDES, validateSetup, type SeatCount, type SetupRequest } from '../../game/playerConfig';
import { loadProfiles } from '../../persist/store';

/** How long the board takes to be chalked while the table is set up, and when Start is pressed. */
const LIVE_DRAW_MS = 7000;
const FINISH_DRAW_MS = 900;

function prefersReduced(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface SetupScreenProps {
  /** A name for the first player (the signed-in player's display name). */
  defaultName?: string;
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
  defaultName = '',
}: SetupScreenProps) {
  const [totalSeats, setTotalSeats] = useState<SeatCount>(2);
  const [humanCount, setHumanCount] = useState(1);
  const [names, setNames] = useState<string[]>([defaultName, '', '', '']);
  /** Team Up is only reached from its own home choice; pass and play is always the standard game. */
  const teamMode = mode === 'team';
  const [profiles] = useState(() => loadProfiles());
  const [exiting, setExiting] = useState(false);
  /** The board is chalked from scratch while the table is set up (0 to 1). */
  const [draw, setDraw] = useState(() => (prefersReduced() ? 1 : 0));
  const [finishing, setFinishing] = useState(false);
  useEffect(() => {
    if (draw >= 1 && !finishing) return;
    const dur = finishing ? FINISH_DRAW_MS : LIVE_DRAW_MS;
    const from = draw;
    const start = performance.now();
    let raf = 0;
    let lastSet = -Infinity;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      // Update the board about 12 times a second: smooth enough, and light enough not to lag.
      if (t >= 1 || now - lastSet >= 80) {
        lastSet = now;
        setDraw(from + (1 - from) * t);
      }
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // The drawing runs once on mount, and again (quicker) when Start game is pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finishing]);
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
  const [timer, setTimer] = useState<TimerChoice>(NO_TIMER);
  const timerSet = timerOf(timer);
  const request: SetupRequest = { totalSeats, humanCount: humans, names, botLevel: BOT_LEVEL, teamMode, ...(timerSet.minutes ? { timerMinutes: timerSet.minutes } : {}) };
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

  /** Start game is pending until the board is fully chalked; then the zoom into the game begins. */
  const pendingStart = useRef<SetupRequest | null>(null);
  const launch = () => {
    if (exiting) return;
    pendingStart.current = { ...request, names: names.slice(0, humans) };
    setExiting(true);
    setFinishing(true);
  };
  useEffect(() => {
    if (!finishing || draw < 1 || !pendingStart.current) return;
    const payload = pendingStart.current;
    pendingStart.current = null;
    const t = setTimeout(() => onStart(payload, defaultTestMode), 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw, finishing]);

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
            <Board seats={boardSeats} coins={[]} drawProgress={draw} />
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
        {!teamMode && <TimerPicker value={timer} onChange={setTimer} compact />}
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
          disabled={(problems.length > 0 || teamMode) || timerSet.problem !== null || exiting}
          onClick={launch}
        >
          {submitLabel}
        </button>
      </div>
      </section>
    </main>
  );
}
