import { useState } from 'react';
import { Board, type BoardSeat } from '../Board';

import { SAFE_CELLS_VERIFIED } from '../../game/boardConfig';
import { PLAYER_1_PATH, ROUTE_LENGTH, routeForSide, validateRoute } from '../../game/pathConfig';
import { SEAT_SIDES } from '../../game/playerConfig';
import { clearHistory, loadHistory, loadSettings, saveSettings, type Settings } from '../../persist/store';
import { HOME_SIDES } from '../../game/boardConfig';

/* ── Home-screen icons (inline, no dependency) ── */
const Icon = {
  online: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="2.6" /><circle cx="18" cy="6" r="2.6" /><circle cx="18" cy="18" r="2.6" /><path d="M8.3 10.8 15.8 7.2M8.3 13.2l7.5 3.6" /></svg>
  ),
  team: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="9" r="3" /><circle cx="16" cy="9" r="3" /><path d="M3 19c.8-3 2.8-4.5 5-4.5s4.2 1.5 5 4.5M11 19c.8-3 2.8-4.5 5-4.5s4.2 1.5 5 4.5" /></svg>
  ),
  board: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="2" /><path d="M9.5 3.5v17M14.5 3.5v17M3.5 9.5h17M3.5 14.5h17" /></svg>
  ),
  history: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4M12 8v4.5l3 2" /></svg>
  ),
  howto: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.4 2.4 0 1 1 3.4 2.2c-.6.3-1 .9-1 1.6v.4M12 17h.01" /></svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7" /></svg>
  ),
  play: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" /></svg>
  ),
  resume: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /><path d="M10 9v6l4.5-3z" fill="currentColor" stroke="none" /></svg>
  ),
};

/** Decorative seeds drifting behind the hero. Purely visual, hidden from screen readers. */
const DRIFT_SEEDS: { x: number; y: number; s: number; d: number; r: number }[] = [
  { x: 8, y: 14, s: 1.0, d: 0, r: -24 }, { x: 88, y: 10, s: 0.7, d: 1.4, r: 18 },
  { x: 14, y: 72, s: 0.8, d: 2.2, r: 40 }, { x: 82, y: 68, s: 1.2, d: 0.6, r: -12 },
  { x: 50, y: 88, s: 0.6, d: 3.1, r: 60 }, { x: 93, y: 40, s: 0.55, d: 1.9, r: 8 },
  { x: 4, y: 44, s: 0.6, d: 2.7, r: -50 },
];

function DriftSeed({ s }: { s: (typeof DRIFT_SEEDS)[number] }) {
  return (
    <span
      className="drift-seed"
      style={{ left: `${s.x}%`, top: `${s.y}%`, '--sz': `${s.s * 46}px`, animationDelay: `${-s.d}s`, transform: `rotate(${s.r}deg)` } as React.CSSProperties}
    >
      <svg viewBox="0 0 40 60" aria-hidden="true">
        <defs>
          <radialGradient id="drift-body" cx="34%" cy="28%" r="78%">
            <stop offset="0%" stopColor="#c08a58" />
            <stop offset="45%" stopColor="#7d4a25" />
            <stop offset="100%" stopColor="#261308" />
          </radialGradient>
        </defs>
        <path d="M20 2 C34 16 34 44 20 58 C6 44 6 16 20 2 Z" fill="url(#drift-body)" stroke="#23120a" strokeWidth="1.2" />
        <ellipse cx="16" cy="24" rx="4.5" ry="8" fill="#fff6d6" opacity="0.55" />
      </svg>
    </span>
  );
}

export function HomeScreen(props: {
  canContinue: boolean;
  onStart: () => void;
  onContinue: () => void;
  onOnline: () => void;
  onTeamUp: () => void;
  onPreview: () => void;
  onHistory: () => void;
  onHowTo: () => void;
  onSettings: () => void;
}) {

  /** Pointer position over the hero, used for a soft 3D tilt and a glow that follows the cursor. */
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
    e.currentTarget.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
    e.currentTarget.style.setProperty('--tx', `${((e.clientX - r.left) / r.width - 0.5) * 8}deg`);
    e.currentTarget.style.setProperty('--ty', `${-((e.clientY - r.top) / r.height - 0.5) * 8}deg`);
  };
  const onLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--tx', '0deg');
    e.currentTarget.style.setProperty('--ty', '0deg');
  };

  return (
    <main className="home-page">
      <div className="drift-layer" aria-hidden="true">
        {DRIFT_SEEDS.map((s, i) => (
          <DriftSeed key={i} s={s} />
        ))}
      </div>

      <section className="hero-glass" onPointerMove={onMove} onPointerLeave={onLeave} aria-labelledby="home-title">
        <div className="hero-sheen" aria-hidden="true" />
        <p className="eyebrow">A tamarind-seed board game</p>
        <h1 id="home-title" className="hero-title">
          Chintapikkala Aata
          <span className="telugu" lang="te">చింతపిక్కల ఆట</span>
        </h1>
        <p className="hero-lead">
          Seven seeds, a chalk board and a throw that decides everything. Play on one device with friends, or against bots.
        </p>

        <div className="hero-actions">
          <button type="button" className="btn-primary" onClick={props.onStart}>
            <span className="btn-icon">{Icon.play}</span> Start game
          </button>
          {props.canContinue && (
            <button type="button" className="btn-glass" onClick={props.onContinue}>
              <span className="btn-icon">{Icon.resume}</span> Continue game
            </button>
          )}
        </div>
      </section>

      <nav
        className="tile-grid"
        aria-label="More"
        onPointerMove={(e) => {
          const tile = (e.target as HTMLElement).closest<HTMLElement>('.tile');
          if (!tile) return;
          const r = tile.getBoundingClientRect();
          tile.style.setProperty('--mx', `${e.clientX - r.left}px`);
          tile.style.setProperty('--my', `${e.clientY - r.top}px`);
        }}
      >
        <button type="button" className="tile" onClick={props.onOnline}>
          <span className="tile-icon">{Icon.online}</span>
          <span className="tile-title">Online play</span>
          <span className="tile-sub">Invite friends with a room link</span>
        </button>
        <button type="button" className="tile" onClick={props.onPreview}>
          <span className="tile-icon">{Icon.board}</span>
          <span className="tile-title">Board and routes</span>
          <span className="tile-sub">See every path on the board</span>
        </button>
        <button type="button" className="tile" onClick={props.onHistory}>
          <span className="tile-icon">{Icon.history}</span>
          <span className="tile-title">Game history</span>
          <span className="tile-sub">Past results on this device</span>
        </button>
        <button type="button" className="tile" onClick={props.onHowTo}>
          <span className="tile-icon">{Icon.howto}</span>
          <span className="tile-title">How to play</span>
          <span className="tile-sub">Throws, draws and the pivot</span>
        </button>
        <button type="button" className="tile" onClick={props.onSettings}>
          <span className="tile-icon">{Icon.settings}</span>
          <span className="tile-title">Settings</span>
          <span className="tile-sub">Animation and defaults</span>
        </button>
        <button type="button" className="tile tile-pending" onClick={props.onTeamUp}>
          <span className="tile-icon">{Icon.team}</span>
          <span className="tile-title">Team Up</span>
          <span className="tile-sub">Rules pending confirmation</span>
          <span className="tile-badge">Pending</span>
        </button>
      </nav>

    </main>
  );
}

export function BoardPreviewScreen({ onBack }: { onBack: () => void }) {
  const [showRoute, setShowRoute] = useState(true);
  const [routeSeat, setRouteSeat] = useState(0);
  const seats: BoardSeat[] = SEAT_SIDES[4].map((side, seat) => ({ seat, name: `Player ${seat + 1}`, side }));
  const side = seats[routeSeat].side;
  const route = routeForSide(side);
  const problems = validateRoute(route, { start: route[0], end: route[route.length - 1] });

  return (
    <main className="screen">
      <h1>Board and routes</h1>
      <div className="notice preview-notice">
        <strong>Safe cells: {SAFE_CELLS_VERIFIED ? 'transcribed from the image' : 'UNVERIFIED'}</strong>
        <p>
          The 13 X-marked safe cells were transcribed from the reference board image (reference/board-reference.png).
          Please confirm them against the physical board.
        </p>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={showRoute} onChange={(e) => setShowRoute(e.target.checked)} /> Show route
      </label>{' '}
      <label>
        Route for{' '}
        <select value={routeSeat} onChange={(e) => setRouteSeat(Number(e.target.value))}>
          {seats.map((s) => (
            <option key={s.seat} value={s.seat}>{s.name} ({s.side})</option>
          ))}
        </select>
      </label>
      <p>
        Route check: {problems.length === 0 ? `OK, ${route.length} cells (expected ${ROUTE_LENGTH}).` : problems.join(' ')}
      </p>
      <div className="preview-board">
        <Board seats={seats} coins={[]} routeSeat={showRoute ? routeSeat : null} />
      </div>
      <p className="muted preview-foot">
        Player 1 is the top home. Cell 1 is {PLAYER_1_PATH[0]} and cell {ROUTE_LENGTH} is {PLAYER_1_PATH[ROUTE_LENGTH - 1]}.
        Homes: {HOME_SIDES.join(', ')}.
      </p>
      <div className="button-row">
        <button type="button" onClick={onBack}>Back</button>
      </div>
    </main>
  );
}

export function HistoryScreen({ onBack }: { onBack: () => void }) {
  const [entries, setEntries] = useState(loadHistory());
  return (
    <main className="screen">
      <h1>Game history</h1>
      {entries.length === 0 && <p>No finished games yet.</p>}
      {entries.length > 0 && (
        <p className="muted small">Latest {Math.min(5, entries.length)} of {entries.length} games.</p>
      )}
      {entries.length > 0 && (
        <table className="history-table">
          <thead>
            <tr><th>Finished</th><th>Winner</th><th>Players</th><th>Captures</th><th>Turns</th></tr>
          </thead>
          <tbody>
            {entries.slice(0, 5).map((e) => (
              <tr key={e.id}>
                <td>{new Date(e.finishedAt).toLocaleString()}</td>
                <td>{e.winnerName}</td>
                <td>{e.seatNames.join(', ')}</td>
                <td>{e.captures.join(', ')}</td>
                <td>{e.turns}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="button-row">
        <button type="button" onClick={onBack}>Back</button>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Delete all game history on this device?')) {
                clearHistory();
                setEntries([]);
              }
            }}
          >
            Clear history
          </button>
        )}
      </div>
    </main>
  );
}

const RULES: { title: string; text: string }[] = [
  { title: 'The seven seeds', text: 'Each player has seven coins. Your home is the semicircle on your side of the board.' },
  { title: 'Throwing', text: 'Press Throw to toss the seven seeds. Count the cream faces: 0 is 14, 1 is 11, and 2 to 7 score their own number.' },
  { title: 'Power throws', text: 'Power throws (5, 6, 7, 11, 12, 14) give another throw. Keep throwing until a normal throw (2, 3, 4) comes up.' },
  { title: 'Drawing coins', text: 'While coins are at home, a power throw must draw them out: 5, 6, 7 and 12 draw one, 11 draws two, 14 draws three.' },
  { title: 'Opening combo', text: 'With all seven coins at home, a 5 and an 11 (in either order) bring all seven out at once.' },
  { title: 'Moving', text: 'Numbers are used in the order they were thrown. Click a glowing coin to move it. Coins walk the outer ring.' },
  { title: 'Captures', text: 'Landing on an opponent on a normal cell captures it, and the captured coin goes home. A capture gives another throw.' },
  { title: 'The pivot', text: 'After a capture, your coins may enter the inner pivot area and go round to the centre D4. Safe X cells cannot be captured on.' },
  { title: 'Winning', text: 'Bring all seven coins to the centre first. Team Up rules are still pending.' },
];

export function HowToPlayScreen({ onBack }: { onBack: () => void }) {
  const [index, setIndex] = useState(0);
  const rule = RULES[index];
  const last = RULES.length - 1;
  return (
    <main className="screen prose">
      <h1>How to play</h1>
      <article className="rule-card" key={index} style={{ animation: 'rise 360ms cubic-bezier(0.2, 0.8, 0.2, 1) both' }}>
        <span className="rule-num">Rule {index + 1} of {RULES.length}</span>
        <h2>{rule.title}</h2>
        <p>{rule.text}</p>
      </article>
      <div className="rule-dots" role="group" aria-label="Choose a rule">
        {RULES.map((r, i) => (
          <button key={r.title} type="button" aria-label={`Rule ${i + 1}: ${r.title}`} aria-current={i === index ? 'true' : undefined} onClick={() => setIndex(i)} />
        ))}
      </div>
      <div className="button-row" style={{ justifyContent: 'space-between' }}>
        <button type="button" onClick={onBack}>Back</button>
        <div className="button-row" style={{ margin: 0 }}>
          <button type="button" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>Previous</button>
          <button type="button" disabled={index === last} onClick={() => setIndex((i) => Math.min(last, i + 1))}>Next</button>
        </div>
      </div>
      <p className="muted small">Some rules are still pending: seed scoring details, extra-turn counts for 12, and Team Up.</p>
    </main>
  );
}

export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const [settings, setSettings] = useState<Settings>(loadSettings());
  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  };
  return (
    <main className="screen">
      <h1>Settings</h1>
      <label className="checkbox">
        <input type="checkbox" checked={settings.animate} onChange={(e) => update({ animate: e.target.checked })} />{' '}
        Animate coin moves
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.defaultTestMode} onChange={(e) => update({ defaultTestMode: e.target.checked })} />{' '}
        Test mode on by default
      </label>
      <div className="button-row">
        <button type="button" onClick={onBack}>Back</button>
      </div>
    </main>
  );
}
