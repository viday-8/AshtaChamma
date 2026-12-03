import { useEffect, useMemo, useRef, useState } from 'react';
import { HOME_SIDE_TURNS, HOME_SIDES, type HomeSide } from '../../game/boardConfig';
import type { SeatConfig } from '../../game/playerConfig';
import { normaliseTurns } from '../../game/coords';
import { Board, type BoardSeat } from '../Board';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { legalMovesFor } from '../../game/movementEngine';
import { chooseBotMove, chooseBotThrow } from '../../game/botEngine';
import { actionForMove } from '../../game/movementEngine';
import { FINISHED_INDEX, LAST_TRACK_INDEX } from '../../game/pathConfig';
import { throwKind, rollSeeds } from '../../game/seedEngine';
import { ThrowField } from '../ThrowField';
import { VIEW } from '../boardGeometry';
import { crossedEdges, wearEdges, type EdgeWear } from '../chalkWear';
import { buildSeedLayout, type SeedLayout } from '../throwLayout';
import { appendHistory, clearGame, saveGame, type Settings } from '../../persist/store';
import { SEAT_COLORS } from '../../game/playerConfig';
import type { Coin, GameState, LogEntry, Move } from '../../game/types';

export interface GameScreenProps {
  transport: GameTransport;
  mode: 'local' | 'online';
  /** Online only: the seat this browser controls. */
  mySeat: number | null;
  settings: Settings;
  inviteLink?: string | null;
  onHome: () => void;
  onNewGame: () => void;
  /** True while the game animates away for a new game. */
  leaving?: boolean;
}

interface Anim {
  coinId: string;
  index: number;
  target: number;
}

const STEP_MS = 140;
/** Time a player has to throw once the Throw button appears. After this, the game throws for them. */
export const THROW_TIMEOUT_MS = 15000;
/** Time from a throw until the seeds have landed, bounced and reached the tray. */
const SETTLE_MS = 2400;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function countsFor(coins: Coin[], seat: number) {
  const mine = coins.filter((c) => c.seat === seat);
  return {
    home: mine.filter((c) => c.state === 'HOME').length,
    board: mine.filter((c) => c.state === 'ON_BOARD').length,
    finished: mine.filter((c) => c.state === 'FINISHED').length,
  };
}

/** Where a home is drawn after the board has turned by the given quarter turns. */
function displaySideOf(side: HomeSide, turns: number): HomeSide {
  return HOME_SIDES[(HOME_SIDE_TURNS[side] + turns) % 4];
}

/**
 * The seat whose home is drawn at the bottom: the viewer. Online that is your own seat. Locally it is
 * the human whose turn it is, or the last human to play while a bot is moving.
 */
function viewerSeatOf(state: GameState, mode: 'local' | 'online', mySeat: number | null): number {
  if (mode === 'online') return mySeat ?? 0;
  if (state.config.seats[state.currentSeat]?.kind === 'human') return state.currentSeat;
  return state.lastHumanSeat ?? state.config.seats.find((s) => s.kind === 'human')?.seat ?? 0;
}

/** Quarter turns that bring the viewer's home to the bottom. */
function viewTurnsOf(state: GameState, mode: 'local' | 'online', mySeat: number | null): number {
  const side = state.config.seats[viewerSeatOf(state, mode, mySeat)]?.side ?? 'bottom';
  return normaliseTurns(HOME_SIDE_TURNS.bottom - HOME_SIDE_TURNS[side]);
}

export function GameScreen({ transport, mode, mySeat, settings, inviteLink, onHome, onNewGame, leaving = false }: GameScreenProps) {
  const [update, setUpdate] = useState<RoomUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (leaving) setMenuOpen(false);
  }, [leaving]);
  const [anim, setAnim] = useState<Anim | null>(null);
  /** The latest throw as shown on the board (display only). id restarts the animation. */
  const [throwView, setThrowView] = useState<{ id: number; seeds: SeedLayout[]; value: number; kind: 'normal' | 'power' | null; seat: number | null } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /** Where the stage and board are on screen (px), so seeds can rest in the free space beside each home. */
  const [layout, setLayout] = useState<{ w: number; h: number; ox: number; oy: number; s: number } | null>(null);
  const lastThrowRef = useRef<GameState['lastThrow'] | null>(null);
  const prevCoinsRef = useRef<Coin[] | null>(null);
  /** Chalk wear on each grid segment. Coins crossing a line fade it; at 50% it is drawn again. */
  const [wear, setWear] = useState<Record<string, EdgeWear>>({});
  const savedOverGameRef = useRef(false);
  /** Accumulated board angle, so the board always turns the short way round. */
  const viewDegRef = useRef(0);

  /** The newest state from the game. Actions and saves always use this one. */
  const liveState: GameState | null = update?.state ?? null;
  /** The throw whose seeds have finished settling. Until then, its number stays hidden. */
  const [settledThrow, setSettledThrow] = useState<GameState['lastThrow']>(null);
  /** The board and numbers shown on screen. It lags behind while the seeds are in the air. */
  const [shownState, setShownState] = useState<GameState | null>(null);
  const liveThrow = liveState?.lastThrow ?? null;
  const holding = !!liveThrow && !!liveThrow.faces && liveThrow !== settledThrow;
  const state: GameState | null = holding && shownState ? shownState : liveState;

  // Show the new state once the seeds have settled.
  useEffect(() => {
    if (!holding || !liveThrow) return;
    const t = setTimeout(() => {
      setSettledThrow(liveThrow);
      setShownState(liveState);
    }, prefersReducedMotion() ? 0 : SETTLE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveThrow, holding]);

  useEffect(() => {
    if (!holding && liveState) setShownState(liveState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState, holding]);

  // Subscribe to the transport.
  useEffect(() => {
    const unsubUpdates = transport.subscribeToUpdates((u) => {
      setUpdate(u);
      setError(null);
    });
    const unsubErrors = transport.subscribeToErrors((message) => setError(message));
    const current = transport.currentState();
    if (current) {
      setUpdate({ state: current, claimedSeats: [], waitingFor: [] });
    }
    return () => {
      unsubUpdates();
      unsubErrors();
    };
  }, [transport]);

  // A new throw (by anyone) is drawn with the seeds the engine actually used.
  useEffect(() => {
    const thrown = liveState?.lastThrow ?? null;
    if (!thrown || thrown === lastThrowRef.current || !thrown.faces) return;
    lastThrowRef.current = thrown;
    setThrowView((prev) => ({
      id: (prev?.id ?? 0) + 1,
      seeds: buildSeedLayout(thrown.faces!.map((f) => f === 'bright')),
      value: thrown.value,
      kind: throwKind(thrown.value),
      seat: thrown.seat ?? null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.lastThrow]);

  // Save local games, and record finished ones in history.
  useEffect(() => {
    if (!liveState || mode !== 'local') return;
    if (liveState.phase === 'GAME_OVER') {
      if (!savedOverGameRef.current) {
        savedOverGameRef.current = true;
        appendHistory({
          id: `${Date.now()}`,
          finishedAt: liveState.finishedAt ?? new Date().toISOString(),
          winnerName: liveState.config.seats[liveState.winner ?? 0]?.name ?? 'Unknown',
          seatNames: liveState.config.seats.map((s) => s.name),
          captures: liveState.captures,
          turns: liveState.turnNumber,
          mode: 'local',
        });
        clearGame();
      }
    } else {
      saveGame(liveState);
    }
  }, [liveState, mode]);

  // Move animation: walk the coin cell by cell along its route.
  useEffect(() => {
    if (!state) return;
    const prev = prevCoinsRef.current;
    prevCoinsRef.current = state.coins;
    if (!prev) return;
    const moved = state.coins.find((c) => {
      const before = prev.find((p) => p.id === c.id);
      return before !== undefined && before.pathIndex !== c.pathIndex && c.pathIndex >= 0;
    });
    if (!moved) return;
    const before = prev.find((p) => p.id === moved.id)!;
    const start = before.pathIndex < 0 ? 0 : before.pathIndex;
    const end = moved.pathIndex >= FINISHED_INDEX ? LAST_TRACK_INDEX : moved.pathIndex;
    if (settings.animate && !prefersReducedMotion() && end > start) {
      setAnim({ coinId: moved.id, index: start, target: end });
    } else {
      setAnim(null);
      // No animation: the whole path is crossed at once.
      setWear((w) => wearEdges(w, crossedEdges(state, moved.id, start, end)));
    }
  }, [state, settings.animate]);

  useEffect(() => {
    if (!anim) return;
    if (anim.index >= anim.target) {
      setAnim(null);
      return;
    }
    const t = setTimeout(() => {
      // Each step crosses one chalk segment: that segment wears by 5%.
      if (state) setWear((w) => wearEdges(w, crossedEdges(state, anim.coinId, anim.index, anim.index + 1)));
      setAnim((a) => (a ? { ...a, index: a.index + 1 } : a));
    }, STEP_MS);
    return () => clearTimeout(t);
  }, [anim]);

  // Bots (local games only). Online games are driven by the server.
  useEffect(() => {
    if (mode !== 'local' || !state || anim || holding) return;
    if (state.phase !== 'AWAIT_THROW' && state.phase !== 'AWAIT_MOVE') return;
    const seat = state.config.seats[state.currentSeat];
    if (!seat || seat.kind !== 'bot') return;
    const t = setTimeout(() => {
      if (state.phase === 'AWAIT_THROW') {
        transport.sendMove({ type: 'THROW', source: chooseBotThrow(state) }, state.version);
      } else if (state.pending.length) {
        const move = chooseBotMove(state, state.currentSeat, state.pending[0]);
        if (move) transport.sendMove(actionForMove(move), state.version);
      }
    }, settings.botDelayMs);
    return () => clearTimeout(t);
  }, [state, anim, holding, mode, transport, settings.botDelayMs]);

  // The turn switches instantly. Any pass-device state (only possible in an old save) is
  // cleared straight away, with no dialog.
  const passing = state?.phase === 'PASS_DEVICE' && mode === 'local';
  useEffect(() => {
    if (passing && state) transport.sendMove({ type: 'ACK_PASS' }, state.version);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passing, state?.turnNumber]);

  // Measure the stage and the board, so the seed overlay can cover the whole stage.
  const hasState = state !== null;
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const board = el.querySelector('.board-wrap') as HTMLElement | null;
      if (!board) return;
      const next = { w: el.clientWidth, h: el.clientHeight, ox: board.offsetLeft, oy: board.offsetTop, s: board.offsetWidth };
      // Only replace the layout when something moved, so the seed animation is not restarted.
      setLayout((prev) => (prev && prev.w === next.w && prev.h === next.h && prev.ox === next.ox && prev.oy === next.oy && prev.s === next.s ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasState]);

  /** The overlay's coordinates are board units, so it can reach the space outside the board. */
  const stageViewBox = layout
    ? `${-layout.ox / (layout.s / VIEW)} ${-layout.oy / (layout.s / VIEW)} ${layout.w / (layout.s / VIEW)} ${layout.h / (layout.s / VIEW)}`
    : `0 0 ${VIEW} ${VIEW}`;

  /**
   * Where the seeds rest: in the free space beside the thrower's information, never on the board.
   * Top and bottom: left of the home. Right and left: above the home.
   */
  const restingSeeds = useMemo(() => {
    if (!throwView) return [];
    const seatSide = state?.config.seats.find((s) => s.seat === throwView.seat)?.side ?? 'top';
    const side = state ? displaySideOf(seatSide, viewTurnsOf(state, mode, mySeat)) : seatSide;
    if (!layout) return throwView.seeds;
    const { ox, oy, s } = layout;
    const k = s / VIEW;
    let cx: number;
    let cy: number;
    if (side === 'top') { cx = ox + 0.576 * s - 85; cy = oy / 2; }
    else if (side === 'bottom') { cx = ox + 0.576 * s - 85; cy = oy + s + oy / 2; }
    else if (side === 'right') { cx = ox + s + ox / 2; cy = oy + 0.5 * s - 60; }
    else { cx = ox / 2; cy = oy + 0.5 * s - 60; }
    const spots: [number, number][] = [[-39, -12], [-13, -12], [13, -12], [39, -12], [-26, 14], [0, 14], [26, 14]];
    return throwView.seeds.map((seed, i) => {
      const [dx, dy] = spots[i % spots.length];
      return { ...seed, trayX: (cx + dx - ox) / k, trayY: (cy + dy - oy) / k };
    });
  }, [throwView, layout?.ox, layout?.oy, layout?.s, state?.config.seats, state?.currentSeat, mode, mySeat]);

  // Throw timer: when this player's Throw button appears, the game throws for them after 15 seconds.
  const throwRef = useRef<() => void>(() => {});
  const humanToThrow = !!state && (mode === 'local' ? state.config.seats[state.currentSeat]?.kind === 'human' : mySeat === state.currentSeat);
  const canThrowNow = humanToThrow && !!state && state.phase === 'AWAIT_THROW' && anim === null && !holding;
  useEffect(() => {
    if (!canThrowNow) return;
    const t = setTimeout(() => throwRef.current(), THROW_TIMEOUT_MS);
    return () => clearTimeout(t);
    // Restart the timer for each new decision (each new state version), not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canThrowNow, state?.version]);

  // Keyboard: Space throws when it is this player's turn to throw; Escape closes the menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
      const target = e.target as HTMLElement | null;
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'SELECT' || target?.tagName === 'TEXTAREA';
      if (e.key === ' ' && canThrowNow && !typing && target?.tagName !== 'BUTTON') {
        e.preventDefault();
        throwRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canThrowNow]);

  const seats: BoardSeat[] = useMemo(
    () => (state ? state.config.seats.map((s) => ({ seat: s.seat, name: s.name, side: s.side })) : []),
    [state],
  );

  if (!state) {
    return (
      <main className="screen">
        <p role="status">Connecting to the game…</p>
        {error && <p role="alert" className="error-text">{error}</p>}
        <button type="button" onClick={onHome}>Back to home</button>
      </main>
    );
  }

  const current = state.config.seats[state.currentSeat];
  const isMyTurn = mode === 'local' ? current.kind === 'human' : mySeat === state.currentSeat;
  const busy = anim !== null;
  const canAct = isMyTurn && !busy && !holding;

  const legalMoves = state.phase === 'AWAIT_MOVE' && state.pending.length && isMyTurn
    ? legalMovesFor(state, state.currentSeat, state.pending[0])
    : [];
  const legal = Object.fromEntries(legalMoves.map((m) => [m.coinId, m.destinationId]));
  // The bonus marker shows while this player is still throwing (after a power throw).
  const bonusThrow = state.phase === 'AWAIT_THROW' && isMyTurn && state.rolling && state.turnThrows.length > 0;

  const displayIndex = (coin: Coin) => (anim && anim.coinId === coin.id ? anim.index : coin.pathIndex);

  const send = (action: Parameters<GameTransport['sendMove']>[0]) => {
    setError(null);
    transport.sendMove(action, state.version);
  };

  // Throw the seven seeds. The value comes from the faces (cream faces count).
  const throwNow = () => send({ type: 'THROW', source: { kind: 'seeds', faces: rollSeeds() } });

  // The throw timer is set up above, before the early return. Keep its target current.
  throwRef.current = throwNow;

  // Every legal move is one click: a draw, or a coin that can move.
  const playMove = (move: Move) => send(actionForMove(move));

  const waiting = update?.waitingFor ?? [];
  const gameOver = state.phase === 'GAME_OVER';
  const winner = gameOver && state.winner !== null ? state.config.seats[state.winner] : null;
  const lastLog: LogEntry | undefined = state.log[state.log.length - 1];

  /** One player's information, beside their home. Throw, draw and move cues appear here only. */
  const turns = viewTurnsOf(state, mode, mySeat);
  // The board turns the short way round to the viewer's home at the bottom
  const targetDeg = turns * 90;
  const curDeg = ((viewDegRef.current % 360) + 360) % 360;
  let delta = (((targetDeg - curDeg) % 360) + 360) % 360;
  if (delta > 180) delta -= 360;
  viewDegRef.current += delta;
  const boardDeg = viewDegRef.current;

  const renderCard = (seatCfg: SeatConfig) => {
    const side = displaySideOf(seatCfg.side, turns);
    const cfg = seatCfg;
    const c = countsFor(state.coins, cfg.seat);
    const isCurrent = cfg.seat === state.currentSeat && !gameOver;
    const mine = mode === 'online' ? cfg.seat === mySeat : cfg.kind === 'human';
    const showThrow = isCurrent && mine && state.phase === 'AWAIT_THROW' && canAct;
    const showSequence = isCurrent && state.turnThrows.length > 0;
    const color = SEAT_COLORS[cfg.seat];
    return (
      <section
        className={`seat-info pos-${side}${isCurrent ? ' current' : ''}`}
        style={{ '--seat': color } as React.CSSProperties}
        aria-label={`${cfg.name}, ${cfg.kind === 'bot' ? 'bot' : 'player'}`}
        aria-current={isCurrent ? 'true' : undefined}
      >
        {/* Throw sits above the name, so the player's action is the first thing they see */}
        {(showThrow || (isCurrent && bonusThrow && mine)) && (
          <div className="seat-actions">
            {isCurrent && bonusThrow && mine && <span className="bonus-tag">+ Bonus throw</span>}
            {showThrow && (
              <button type="button" className="throw-button" onClick={throwNow}>
                <span key={state.version} className="throw-timer" aria-hidden="true" />
                Throw
              </button>
            )}
          </div>
        )}

        {/* The throw numbers sit to the left of the name */}
        <div className="seat-namerow">
          {showSequence && (
            <div className="sequence" aria-label={`Throws: ${state.turnThrows.join(', ')}`}>
              {state.turnThrows.map((v, i) => {
                const used = i < state.turnThrows.length - state.pending.length;
                const active = state.phase === 'AWAIT_MOVE' && i === state.turnThrows.length - state.pending.length;
                return (
                  <span key={i}>
                    <span className={used ? 'seq used' : active ? 'seq active' : 'seq'}>{v}</span>
                    {i < state.turnThrows.length - 1 && <span className={used ? 'seq-sep used' : 'seq-sep'}>, </span>}
                  </span>
                );
              })}
            </div>
          )}
          <header className="home-card-head">
            <span className="home-name">
              {cfg.name}
              <small>{cfg.kind === 'bot' ? ` · bot` : mode === 'online' && cfg.seat === mySeat ? ' · you' : ''}</small>
            </span>
          </header>
        </div>
        <p className="home-stats">
          Home {c.home} · Track {c.board} · Centre {c.finished} · Captures {state.captures[cfg.seat]}
        </p>
      </section>
    );
  };

  return (
    <main className={`game-screen${leaving ? ' is-leaving' : ''}`}>
      <div className="stage" ref={stageRef}>
      <section className="board-wrap" aria-label="Board" style={{ viewTransitionName: 'game-board' } as React.CSSProperties}>
          <Board
            degrees={boardDeg}
            seats={seats}
            coins={state.coins}
            displayIndex={displayIndex}
            legal={isMyTurn && !busy && !holding ? legal : {}}
            wear={wear}
            onCoinClick={
              canAct && state.phase === 'AWAIT_MOVE'
                ? (id) => {
                    const move = legalMoves.find((m) => m.coinId === id);
                    if (move) playMove(move);
                  }
                : undefined
            }
          />
      </section>
          {state.config.seats.map((seatCfg) => renderCard(seatCfg))}
          {throwView && layout && (
            <ThrowField
              key={throwView.id}
              seeds={restingSeeds}
              value={throwView.value}
              kind={throwView.kind}
              viewBox={stageViewBox}
            />
          )}
      </div>

      {/* Three-dot menu: log, developer tools, invite link, home and new game */}
      <div className={`menu-wrap${menuOpen ? ' open' : ''}`}>
        <button
          type="button"
          className="menu-button"
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span aria-hidden="true">⋮</span>
        </button>
        <aside className="drawer" aria-label="Game menu">
          <h2>Menu</h2>
          {error && <p role="alert" className="error-text">{error}</p>}
          {mode === 'online' && waiting.length > 0 && inviteLink && (
            <p className="muted">
              Invite link: <a href={inviteLink}>{inviteLink}</a>
            </p>
          )}
          <h2>Log</h2>
          <ol className="log" aria-live="polite">
            {state.log.slice(-40).map((entry, i) => (
              <li key={`${state.log.length}-${i}`}>{entry.text}</li>
            ))}
          </ol>
          <div className="button-row">
            <button type="button" onClick={onHome}>Home</button>
            {mode === 'local' && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Start a new game? The current game will be deleted.')) onNewGame();
                }}
              >
                New game
              </button>
            )}
          </div>
        </aside>
      </div>

      {gameOver && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="over-title">
          <div className="overlay-card">
            <h2 id="over-title">{winner ? `${winner.name} wins!` : 'Game over'}</h2>
            <p>Turns played: {state.turnNumber}</p>
            <table>
              <thead>
                <tr><th>Player</th><th>Captures</th><th>Centre</th></tr>
              </thead>
              <tbody>
                {state.config.seats.map((s) => (
                  <tr key={s.seat}>
                    <td>{s.name}</td>
                    <td>{state.captures[s.seat]}</td>
                    <td>{countsFor(state.coins, s.seat).finished}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="button-row">
              <button type="button" onClick={onNewGame}>New game</button>
              <button type="button" onClick={onHome}>Home</button>
            </div>
          </div>
        </div>
      )}
      {/* Keep the last log line available for screen readers without a visible notice. */}
      <span className="sr-only" aria-live="polite">{lastLog?.text ?? ''}</span>
    </main>
  );
}
