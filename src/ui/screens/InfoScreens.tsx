import { useState } from 'react';
import { Board, type BoardSeat } from '../Board';

import { SAFE_CELLS_VERIFIED } from '../../game/boardConfig';
import { PLAYER_1_PATH, ROUTE_LENGTH, routeForSide, validateRoute } from '../../game/pathConfig';
import { SEAT_SIDES } from '../../game/playerConfig';
import { clearHistory, loadHistory, loadSettings, saveSettings, type Settings } from '../../persist/store';
import type { BotLevel } from '../../game/playerConfig';
import { HOME_SIDES } from '../../game/boardConfig';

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
  const [crashNow, setCrashNow] = useState(false);
  if (crashNow) throw new Error('Deliberate test crash (development only)');
  return (
    <main className="screen home">
      <h1>
        Chintapikkala Aata
        <span className="telugu" lang="te">చింతపిక్కల ఆట</span>
      </h1>
      <p className="muted">A digital Telugu board game of tamarind seeds. Local play with friends and bots.</p>
      <div className="menu">
        <button type="button" onClick={props.onStart}>Start game</button>
        {props.canContinue && <button type="button" onClick={props.onContinue}>Continue game</button>}
        <button type="button" onClick={props.onOnline}>Online play</button>
        <button type="button" onClick={props.onTeamUp}>Team Up (rules pending)</button>
        <button type="button" onClick={props.onPreview}>Board and routes</button>
        <button type="button" onClick={props.onHistory}>Game history</button>
        <button type="button" onClick={props.onHowTo}>How to play</button>
        <button type="button" onClick={props.onSettings}>Settings</button>
      </div>
      {import.meta.env.DEV && (
        <p>
          <button type="button" onClick={() => setCrashNow(true)}>Test the error screen (dev only)</button>
        </p>
      )}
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
      <div className="notice">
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
      <Board seats={seats} coins={[]} routeSeat={showRoute ? routeSeat : null} />
      <p className="muted">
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
        <table>
          <thead>
            <tr><th>Finished</th><th>Winner</th><th>Players</th><th>Captures</th><th>Turns</th></tr>
          </thead>
          <tbody>
            {entries.map((e) => (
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

export function HowToPlayScreen({ onBack }: { onBack: () => void }) {
  return (
    <main className="screen prose">
      <h1>How to play</h1>
      <ul>
        <li>Each player has seven seeds (coins). Your home is the semicircle on your side of the board.</li>
        <li>Press Throw to toss the seven seeds. Count the cream faces: 0 is 14, 1 is 11, and 2 to 7 score their own number.</li>
        <li>While coins are still at home, a power throw (5, 6, 7, 11, 12, 14) must draw coins. After that, power throws move the coins on the board.</li>
        <li>Coins move along the track towards the centre. Only one coin may stand on a normal cell.</li>
        <li>Landing on an opponent on a normal cell captures it. The captured coin goes back home.</li>
        <li>Coins on X-marked safe cells cannot be captured. (Safe cells are pending verification.)</li>
        <li>Coins run round the outer ring. After a player makes a capture, their coins may enter the inner pivot area (from F2, B2, B6 or F6 for each side) and go to the centre D4.</li>
        <li>The first player to bring all seven coins to the centre wins.</li>
      </ul>
      <p className="muted">
        Some rules are still waiting for confirmation: the full seed scoring, entry details, extra turns and Team Up. The
        game marks these clearly and uses test mode where needed.
      </p>
      <div className="button-row">
        <button type="button" onClick={onBack}>Back</button>
      </div>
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
      <label>
        Default bot level{' '}
        <select value={settings.defaultBotLevel} onChange={(e) => update({ defaultBotLevel: e.target.value as BotLevel })}>
          <option value="easy">Easy</option>
          <option value="normal">Normal</option>
          <option value="hard">Hard</option>
        </select>
      </label>
      <div className="button-row">
        <button type="button" onClick={onBack}>Back</button>
      </div>
    </main>
  );
}
