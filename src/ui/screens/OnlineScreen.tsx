import { useEffect, useRef, useState } from 'react';
import { cleanPlayerName, MAX_NAME_LENGTH } from '../../game/playerConfig';
import type { GameTransport, RoomUpdate } from '../../net/transport';

/* ───────── Entry: create a room, or join one with its code ───────── */

type EntryStep = 'choose' | 'create' | 'code' | 'join';

export interface OnlineEntryProps {
  /** A room code from the invite link, if the page was opened with one. */
  initialCode: string | null;
  busy: boolean;
  error: string | null;
  onCreate: (name: string) => void;
  onJoin: (code: string, name: string) => void;
  onBack: () => void;
}

const CODE_LENGTH = 6;

export function OnlineEntry({ initialCode, busy, error, onCreate, onJoin, onBack }: OnlineEntryProps) {
  const [step, setStep] = useState<EntryStep>(initialCode ? 'join' : 'choose');
  const [code, setCode] = useState((initialCode ?? '').toUpperCase());
  const [name, setName] = useState('');
  const cleanName = cleanPlayerName(name);
  const cleanCode = code.replace(/[^A-Z2-9]/g, '');

  const back = () => {
    if (step === 'choose') onBack();
    else if (step === 'join' && initialCode) onBack();
    else setStep('choose');
  };

  return (
    <main className="online">
      <section className="online-card" aria-labelledby="online-title">
        <button type="button" className="online-back" onClick={back} aria-label="Back">
          ‹ Back
        </button>

        {step === 'choose' && (
          <>
            <h1 id="online-title">Play online</h1>
            <p className="online-lede">Two players, one board. Each of you plays from your own device.</p>
            <div className="online-choices">
              <button type="button" className="online-choice" onClick={() => setStep('create')}>
                <span className="online-choice-title">Create a room</span>
                <span className="online-choice-sub">Get a code and a link to share</span>
              </button>
              <button type="button" className="online-choice" onClick={() => setStep('code')}>
                <span className="online-choice-title">Join a room</span>
                <span className="online-choice-sub">Enter the code you were sent</span>
              </button>
            </div>
          </>
        )}

        {step === 'code' && (
          <form
            className="online-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (cleanCode.length === CODE_LENGTH) setStep('join');
            }}
          >
            <h1 id="online-title">Room code</h1>
            <input
              className="online-code-input"
              aria-label="Room code"
              value={code}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoFocus
              maxLength={CODE_LENGTH}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))}
            />
            <button type="submit" className="online-primary" disabled={cleanCode.length !== CODE_LENGTH}>
              Continue
            </button>
          </form>
        )}

        {(step === 'create' || step === 'join') && (
          <form
            className="online-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cleanName || busy) return;
              if (step === 'create') onCreate(cleanName);
              else onJoin(cleanCode, cleanName);
            }}
          >
            <h1 id="online-title">{step === 'create' ? 'Your name' : `Join ${cleanCode}`}</h1>
            <p className="online-lede">
              {step === 'create' ? 'This is how the other player will see you.' : 'Choose the name you want to play with.'}
            </p>
            <input
              className="online-name-input"
              aria-label="Your name"
              value={name}
              maxLength={MAX_NAME_LENGTH}
              autoComplete="nickname"
              autoFocus
              placeholder="Name"
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="online-primary" disabled={!cleanName || busy}>
              {busy ? 'Connecting…' : step === 'create' ? 'Create room' : 'Join room'}
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className="online-error">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}

/* ───────── Lobby: waiting for the other player ───────── */

export interface OnlineLobbyProps {
  transport: GameTransport;
  roomId: string;
  /** This browser's seat. */
  seat: number | null;
  /** The invite link to share. */
  link: string;
  /** Called once every player has joined: the game starts. */
  onReady: () => void;
  onLeave: () => void;
}

export function OnlineLobby({ transport, roomId, seat, link, onReady, onLeave }: OnlineLobbyProps) {
  const [update, setUpdate] = useState<RoomUpdate | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => transport.subscribeToUpdates((u) => setUpdate(u)), [transport]);

  const ready = !!update && update.waitingFor.length === 0;
  useEffect(() => {
    if (ready) readyRef.current();
  }, [ready]);

  const copy = async (what: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };

  const seats = update?.state.config.seats ?? [];
  const claimed = update?.claimedSeats ?? [];

  return (
    <main className="online">
      <section className="online-card" aria-labelledby="lobby-title">
        <h1 id="lobby-title">Waiting for the other player</h1>
        <p className="online-lede">Share this code. They can also open the link.</p>

        <div className="online-code-block">
          <span className="online-code" aria-label={`Room code ${roomId}`}>
            {roomId.split('').join(' ')}
          </span>
          <button type="button" className="online-ghost" onClick={() => copy('code', roomId)}>
            {copied === 'code' ? 'Copied' : 'Copy code'}
          </button>
        </div>

        <div className="online-link-row">
          <span className="online-link" title={link}>{link}</span>
          <button type="button" className="online-ghost" onClick={() => copy('link', link)}>
            {copied === 'link' ? 'Copied' : 'Copy link'}
          </button>
        </div>

        <ul className="online-seats" aria-label="Players">
          {seats.map((s) => {
            const joined = claimed.includes(s.seat);
            return (
              <li key={s.seat} className={`online-seat${joined ? ' is-joined' : ''}`}>
                <span className="online-seat-badge" aria-hidden="true">
                  {joined ? s.name.charAt(0).toUpperCase() : '·'}
                </span>
                <span className="online-seat-name">{joined ? s.name : 'Waiting…'}</span>
                {seat === s.seat && <span className="online-seat-tag">You</span>}
              </li>
            );
          })}
          {!update && <li className="online-seat"><span className="online-seat-name">Connecting…</span></li>}
        </ul>

        <button type="button" className="online-ghost online-leave" onClick={onLeave}>
          Leave room
        </button>
      </section>
    </main>
  );
}
