import { useState } from 'react';
import type { SeatCount, SetupRequest } from '../../game/playerConfig';
import { botCountFor } from '../../game/playerConfig';

export interface OnlineScreenProps {
  initialRoomId: string | null;
  onCreate: (setup: SetupRequest) => Promise<void>;
  onJoin: (roomId: string) => Promise<void>;
  onBack: () => void;
  error: string | null;
  busy: boolean;
}

export function OnlineScreen({ initialRoomId, onCreate, onJoin, onBack, error, busy }: OnlineScreenProps) {
  const [totalSeats, setTotalSeats] = useState<SeatCount>(2);
  const [humanCount, setHumanCount] = useState(2);
  const [code, setCode] = useState(initialRoomId ?? '');
  const humans = Math.min(humanCount, totalSeats);

  return (
    <main className="screen">
      <h1>Online play</h1>
      <p className="notice online-note">
        Online rooms need the room server to be running (see README, section “Online play”). Each human joins from their
        own device with the invite link. Bots are run by the server.
      </p>

      <section aria-labelledby="join-h">
        <h2 id="join-h">Join a room</h2>
        <label>
          Room code{' '}
          <input value={code} onChange={(e) => setCode(e.target.value.trim().toUpperCase())} maxLength={12} />
        </label>{' '}
        <button type="button" disabled={busy || code.length < 4} onClick={() => onJoin(code)}>
          Join
        </button>
      </section>

      <section aria-labelledby="create-h">
        <h2 id="create-h">Create a room</h2>
        <fieldset>
          <legend>Total seats</legend>
          {([2, 3, 4] as SeatCount[]).map((n) => (
            <label key={n}>
              <input
                type="radio"
                name="online-total"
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
        <p className="muted">Bots: {botCountFor(totalSeats, humans)}. The game starts once every human has joined.</p>
        <button
          type="button"
          disabled={busy}
          onClick={() => onCreate({ totalSeats, humanCount: humans, names: [], botLevel: 'mixed', teamMode: false })}
        >
          Create room
        </button>
      </section>

      {error && <p role="alert" className="error-text">{error}</p>}

      <div className="button-row">
        <button type="button" onClick={onBack}>Back</button>
      </div>
    </main>
  );
}
