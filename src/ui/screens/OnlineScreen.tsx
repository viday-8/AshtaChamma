import { useEffect, useRef, useState } from 'react';
import { cleanPlayerName, MAX_NAME_LENGTH } from '../../game/playerConfig';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import type { OnlineSetup } from '../../net/protocol';
import { RoomSetup, TeamBoard } from './TeamBoard';
import { LobbyBoard } from './LobbyBoard';
import { LiveCount, peopleNow } from '../LiveCount';
import { usePresenceBeat } from '../../net/presence';

/* ───────── Entry: create a room, or join one with its code ───────── */

type EntryStep = 'choose' | 'setup' | 'create' | 'code' | 'join';

export interface OnlineEntryProps {
  /** A room code from the invite link, if the page was opened with one. */
  initialCode: string | null;
  busy: boolean;
  error: string | null;
  /** 'standard' for Play online; 'team' for Team Up online (creates a team room). */
  mode: 'standard' | 'team';
  /** Players online right now in this mode. Null when unavailable. */
  liveCount?: number | null;
  onCreate: (setup: OnlineSetup, name: string) => void;
  onJoin: (code: string, name: string) => void;
  onBack: () => void;
}

const CODE_LENGTH = 6;

export function OnlineEntry({ initialCode, busy, error, mode, liveCount = null, onCreate, onJoin, onBack }: OnlineEntryProps) {
  const [step, setStep] = useState<EntryStep>(initialCode ? 'join' : 'choose');
  const [code, setCode] = useState((initialCode ?? '').toUpperCase());
  const [name, setName] = useState('');
  const cleanName = cleanPlayerName(name);
  const cleanCode = code.replace(/[^A-Z2-9]/g, '');
  const [setup, setSetup] = useState<OnlineSetup | null>(null);

  const back = () => {
    if (step === 'choose') onBack();
    else if (step === 'join' && initialCode) onBack();
    else if (step === 'create') setStep('setup');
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
            <h1 id="online-title">{mode === 'team' ? 'Team Up online' : 'Play online'}</h1>
            <LiveCount
              count={liveCount}
              text={mode === 'team' ? peopleNow('playing Team Up online') : (n) => `${n} ${n === 1 ? 'player' : 'players'} online, individually, now`}
            />
            <p className="online-lede">
              {mode === 'team'
                ? 'Create a team room and share it. Players join from their own devices, in teams.'
                : 'Each player plays from their own device. Create a room, then share it.'}
            </p>
            <div className="online-choices">
              <button type="button" className="online-choice" onClick={() => setStep('setup')}>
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

        {step === 'setup' && (
          <>
            <h1 id="online-title">Set up the room</h1>
            <p className="online-lede">{mode === 'team' ? 'Choose the players and the team size.' : 'Choose how many players.'}</p>
            <RoomSetup
              mode={mode}
              busy={busy}
              onContinue={(chosen) => {
                setSetup(chosen);
                setStep('create');
              }}
            />
          </>
        )}

        {(step === 'create' || step === 'join') && (
          <form
            className="online-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cleanName || busy) return;
              if (step === 'create' && setup) onCreate(setup, cleanName);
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
  /** Called once the game starts, with this player's seat in the game. */
  onReady: (mySeat: number) => void;
  onLeave: () => void;
  /** The room server address (for the live player count). */
  apiBase?: string;
}

export function OnlineLobby({ transport, roomId, seat, link, onReady, onLeave, apiBase }: OnlineLobbyProps) {
  const [update, setUpdate] = useState<RoomUpdate | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => transport.subscribeToUpdates((u) => setUpdate(u)), [transport]);

  const lobby = update?.lobby;
  // Someone in a lobby is one person in play: the live count includes them.
  usePresenceBeat(apiBase, lobby?.teamMode ? 'team-online' : 'online', 1, true);

  // The room starts when the host starts it. Everyone then moves to their seat in the game.
  const mySeatInGame = lobby?.started ? (lobby.seatOf[seat ?? 0] ?? null) : null;
  useEffect(() => {
    if (mySeatInGame !== null && mySeatInGame >= 0) readyRef.current(mySeatInGame);
  }, [mySeatInGame]);

  const copy = async (what: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };

  if (!lobby) {
    return (
      <LobbyBoard>
        <h1 id="lobby-title">Connecting…</h1>
      </LobbyBoard>
    );
  }

  const joinedPlayers = lobby.players.filter((p) => p.joined);
  const everyoneHere = joinedPlayers.length === lobby.players.length;
  const isHost = seat === lobby.host;
  // Team Up needs two teams with players; standard needs two players.
  const teamsWithPlayers = lobby.slots.filter((slot) => slot.some((p) => lobby.players[p]?.joined)).length;
  const canStart = lobby.teamMode ? teamsWithPlayers >= 2 : joinedPlayers.length >= 2;

  return (
    <LobbyBoard>
      <p className="lobby-kicker">{lobby.teamMode ? 'Team Up room' : 'Online room'}</p>
      <h1 id="lobby-title" className="lobby-title">
        {everyoneHere ? 'Everyone is here' : 'Waiting for others to join'}
      </h1>
      <p className="lobby-lede">
        {joinedPlayers.length} of {lobby.players.length} joined.
        {lobby.teamMode ? ' Move yourself to the team you want.' : ''}
      </p>

      <div className="lobby-invite">
        <div className="lobby-code">
          <span className="lobby-code-value" aria-label={`Room code ${roomId}`}>{roomId}</span>
          <button type="button" className="online-ghost" onClick={() => copy('code', roomId)}>
            {copied === 'code' ? 'Copied' : 'Copy code'}
          </button>
        </div>
        <button type="button" className="online-ghost lobby-copy-link" onClick={() => copy('link', link)}>
          {copied === 'link' ? 'Link copied' : 'Copy link'}
        </button>
      </div>

      {lobby.teamMode ? (
        <TeamBoard
          layout={{ teamSize: lobby.teamSize, slots: lobby.slots }}
          chips={lobby.players.map((p) => ({
            player: p.index,
            label: p.joined ? (p.name ?? `Player ${p.index + 1}`) : 'Open',
            short: p.joined ? (p.name ?? '?').trim().charAt(0).toUpperCase() || '?' : '·',
          }))}
          canMove={(player) => player === seat && !lobby.started}
          onMove={(player, toSlot) => transport.moveLobbyPlayer?.(player, toSlot)}
        />
      ) : (
        <ul className="lobby-players" aria-label="Players">
          {lobby.players.map((p) => (
            <li key={p.index} className={p.joined ? 'is-joined' : ''}>
              <span className="lobby-avatar" aria-hidden="true">{p.joined ? (p.name ?? '?').trim().charAt(0).toUpperCase() : '·'}</span>
              <span className="lobby-name">{p.joined ? p.name : 'Waiting…'}</span>
              {seat === p.index && <span className="online-seat-tag">You</span>}
            </li>
          ))}
        </ul>
      )}

      {isHost ? (
        <button type="button" className="online-primary lobby-start" disabled={!canStart} onClick={() => transport.startLobbyGame?.()}>
          {canStart ? `Start game with ${joinedPlayers.length} ${joinedPlayers.length === 1 ? 'player' : 'players'}` : 'Start game (need 2 players)'}
        </button>
      ) : (
        <p className="lobby-lede">Waiting for the host to start the game.</p>
      )}
      <button type="button" className="online-ghost online-leave" onClick={onLeave}>
        Leave room
      </button>
    </LobbyBoard>
  );
}
