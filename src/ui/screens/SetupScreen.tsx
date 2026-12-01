import { useState } from 'react';
import { SEAT_COLORS, SEAT_SIDES, botCountFor, validateSetup, type BotLevel, type SeatCount, type SetupRequest } from '../../game/playerConfig';
import { loadProfiles } from '../../persist/store';

export interface SetupScreenProps {
  defaultBotLevel: BotLevel;
  defaultTestMode: boolean;
  onStart: (request: SetupRequest, testMode: boolean) => void;
  onBack: () => void;
  mode?: 'standard' | 'team';
  submitLabel?: string;
}

export function SetupScreen({ defaultBotLevel, defaultTestMode, onStart, onBack, mode = 'standard', submitLabel = 'Start game' }: SetupScreenProps) {
  const [totalSeats, setTotalSeats] = useState<SeatCount>(2);
  const [humanCount, setHumanCount] = useState(1);
  const [names, setNames] = useState<string[]>(['', '', '', '']);
  const [botLevel, setBotLevel] = useState<BotLevel>(defaultBotLevel);
  const [testMode, setTestMode] = useState(defaultTestMode);
  const [teamMode, setTeamMode] = useState(mode === 'team');
  const profiles = loadProfiles();

  const humans = Math.min(humanCount, totalSeats);
  const bots = botCountFor(totalSeats, humans);
  const request: SetupRequest = { totalSeats, humanCount: humans, names, botLevel, teamMode };
  const problems = validateSetup(request);
  const teamBlocked = teamMode;

  const setName = (i: number, value: string) => {
    setNames((prev) => prev.map((n, idx) => (idx === i ? value : n)));
  };

  return (
    <main className="screen">
      <h1>{teamMode ? 'Team Up setup' : 'Game setup'}</h1>

      <fieldset>
        <legend>Game type</legend>
        <label>
          <input type="radio" name="mode" checked={!teamMode} onChange={() => setTeamMode(false)} /> Standard game
        </label>
        <label>
          <input type="radio" name="mode" checked={teamMode} onChange={() => setTeamMode(true)} /> Team Up (rules pending)
        </label>
      </fieldset>

      <fieldset>
        <legend>Total players</legend>
        {([2, 3, 4] as SeatCount[]).map((n) => (
          <label key={n}>
            <input
              type="radio"
              name="total"
              checked={totalSeats === n}
              onChange={() => {
                setTotalSeats(n);
                setHumanCount((h) => Math.min(h, n));
              }}
            />{' '}
            {n}
          </label>
        ))}
      </fieldset>

      <label>
        Human players{' '}
        <select value={humans} onChange={(e) => setHumanCount(Number(e.target.value))}>
          {Array.from({ length: totalSeats }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </label>
      <p className="muted" aria-live="polite">
        Bot players: <strong>{bots}</strong> (filled automatically)
      </p>

      <label>
        Bot level{' '}
        <select value={botLevel} onChange={(e) => setBotLevel(e.target.value as BotLevel)}>
          <option value="easy">Easy (random legal moves)</option>
          <option value="normal">Normal (PRD priorities)</option>
          <option value="hard">Hard (safety-aware)</option>
        </select>
      </label>

      <label className="checkbox">
        <input type="checkbox" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} />{' '}
        Test mode (choose throw values manually)
      </label>

      <h2>Player names</h2>
      <ul className="names">
        {Array.from({ length: totalSeats }, (_, seat) => {
          const isBot = seat >= humans;
          return (
            <li key={seat} className="name-row">
              <span className="swatch" style={{ background: SEAT_COLORS[seat] }} aria-hidden="true" />
              {isBot ? (
                <span>Bot {seat + 1} · {SEAT_SIDES[totalSeats][seat]} home</span>
              ) : (
                <label>
                  Name for seat {seat + 1} ({SEAT_SIDES[totalSeats][seat]} home){' '}
                  <input
                    type="text"
                    list="profile-names"
                    maxLength={20}
                    value={names[seat]}
                    placeholder={`Player ${seat + 1}`}
                    onChange={(e) => setName(seat, e.target.value)}
                  />
                </label>
              )}
            </li>
          );
        })}
      </ul>
      <datalist id="profile-names">
        {profiles.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {teamMode && (
        <section className="notice" aria-label="Team Up status">
          <strong>Rules pending.</strong>
          <p>
            Team Up gameplay is waiting for the owner to confirm team coin count, turn order, teammate captures and
            victory (PRD section 4.5). Teams are shown for layout only. The game cannot start in Team Up mode yet.
          </p>
          <ul>
            <li>Team A: seats 1 and 3 (top and bottom)</li>
            <li>Team B: seats 2 and 4 (right and left)</li>
          </ul>
        </section>
      )}

      {problems.length > 0 && (
        <p role="alert" className="error-text">{problems.join(' ')}</p>
      )}

      <div className="button-row">
        <button type="button" onClick={onBack}>Back</button>
        <button
          type="button"
          disabled={problems.length > 0 || teamBlocked}
          onClick={() => onStart({ ...request, names: names.slice(0, humans) }, testMode)}
        >
          {submitLabel}
        </button>
      </div>
    </main>
  );
}
