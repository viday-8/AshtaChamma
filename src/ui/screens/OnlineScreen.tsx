import { useEffect, useRef, useState } from 'react';
import { cleanPlayerName, MAX_NAME_LENGTH } from '../../game/playerConfig';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import type { OnlineSetup, RoomListing, RoomVisibility } from '../../net/protocol';
import { RoomSetup, TeamBoard } from './TeamBoard';
import { LobbyBoard } from './LobbyBoard';
import { usePresenceBeat } from '../../net/presence';
import { t } from '../../i18n';
import { shareRoom } from '../shareRoom';
import { coinText, refreshCoins, useCoins } from '../../account/coins';
import { CoinIcon, CoinsDialog } from '../Coins';
import { InviteFriendsDialog } from '../Friends';
import { useWakeLock } from '../wakeLock';
import { loadSettings } from '../../persist/store';
import { useSession } from '../../admin/session';
import { chosenDisplayName, useAccount } from '../../account/account';
import { guestName } from '../../account/guest';
import { GUEST_COINS, MIN_BET, WELCOME_COINS, betProblem, type BetView } from '../../net/coins';
import { API_BASE } from '../../net/apiBase';
import { tError } from '../../i18n/logText';
import { Ico } from '../Ico';

/* ───────── Entry: create a room, or join one with its code ───────── */

type EntryStep = 'choose' | 'setup' | 'bet' | 'create' | 'rooms' | 'code' | 'join';

export interface OnlineEntryProps {
  /** A room code from the invite link, if the page was opened with one. */
  initialCode: string | null;
  /** The passcode from a private room's link. */
  initialPasscode?: string | null;
  busy: boolean;
  error: string | null;
  /** 'standard' for Play online; 'team' for Team Up online (creates a team room). */
  mode: 'standard' | 'team';
  /** A name to start with (the signed-in player's display name). */
  defaultName?: string;
  /** `bet` is the stake each player puts in (standard rooms; Team Up rooms are free). */
  onCreate: (setup: OnlineSetup, name: string, bet?: number) => void;
  /** A guest taps "create an account". */
  onSignIn?: () => void;
  onJoin: (code: string, name: string, passcode?: string) => void;
  /** Watch a game that has started, without playing. */
  onWatch?: (code: string, name: string, passcode?: string) => void;
  onBack: () => void;
}

const CODE_LENGTH = 6;

/** The bet of a room, asked from the server once a full code is typed. */
/** The room a guest was about to join when they chose to sign in: after signing in they come back to it. */
export const PENDING_ROOM = 'chintapikkala.pendingRoom';

interface RoomInfoView { bet: BetView | null; visibility: RoomVisibility; started: boolean }

function useRoomBet(code: string | null): RoomInfoView | null {
  const [info, setInfo] = useState<(RoomInfoView & { code: string }) | null>(null);
  useEffect(() => {
    if (!code || code.length !== CODE_LENGTH || typeof fetch === 'undefined' || import.meta.env.MODE === 'test') return;
    let alive = true;
    fetch(`${API_BASE}/api/rooms/${code}/info`)
      .then((r) => (r.ok ? (r.json() as Promise<{ bet?: BetView | null; visibility?: RoomVisibility; started?: boolean }>) : null))
      .then((d) => alive && d && setInfo({ code, bet: d.bet ?? null, visibility: d.visibility ?? 'public', started: !!d.started }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [code]);
  return info && info.code === code ? info : null;
}

/** What a room in the list is, in a few words. */
function modeWords(mode: RoomListing['mode']): string {
  return mode === 'team' ? t('Team Up') : mode === 'timer' ? t('Timer') : mode === 'target' ? t('Target') : t('Standard');
}

/** Every room that is open to join: public and private (a lock marks the private ones). */
function RoomList({ onPick }: { onPick: (room: RoomListing) => void }) {
  const [rooms, setRooms] = useState<RoomListing[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (typeof fetch === 'undefined' || import.meta.env.MODE === 'test') { setRooms([]); return; }
    let alive = true;
    const load = () => {
      fetch(`${API_BASE}/api/rooms`)
        .then((r) => (r.ok ? (r.json() as Promise<{ rooms?: RoomListing[] }>) : Promise.reject(new Error('list'))))
        .then((d) => { if (alive) { setRooms(d.rooms ?? []); setFailed(false); } })
        .catch(() => alive && setFailed(true));
    };
    load();
    const timer = window.setInterval(load, 4000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  if (failed && !rooms) return <p className="online-lede" role="status">{t('Could not load the rooms. Try again in a moment.')}</p>;
  if (!rooms) return <p className="online-lede" role="status"><span className="btn-spinner" aria-hidden="true" /> {t('Looking for rooms…')}</p>;
  if (rooms.length === 0) return <p className="online-lede" role="status">{t('No rooms right now. Create one, or enter a code.')}</p>;
  return (
    <ul className="room-list" aria-label={t('Rooms')}>
      {rooms.map((r) => (
        <li key={r.code}>
          <button type="button" className="room-row" onClick={() => onPick(r)}>
            <span className="room-row-icon" aria-hidden="true"><Ico name={r.visibility === 'private' ? 'lock' : 'globe'} size={18} /></span>
            <span className="room-row-main">
              <span className="room-row-title">{r.host ? t("{name}'s room", { name: r.host }) : t('Room')}</span>
              <span className="room-row-sub">
                {modeWords(r.mode)} · {t('{n} of {total}', { n: r.players, total: r.seats })}
                {r.stake ? <> · <CoinIcon size={12} /> {r.stake}</> : null}
              </span>
            </span>
            <span className={`room-row-state${r.started ? ' is-live' : ''}`}>
              {r.started ? t('In game') : r.players >= r.seats ? t('Full') : t('Waiting')}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function OnlineEntry({ initialCode, initialPasscode = null, busy, error, mode, defaultName = '', onCreate, onJoin, onWatch, onBack, onSignIn }: OnlineEntryProps) {
  const [step, setStep] = useState<EntryStep>(initialCode ? 'join' : 'choose');
  const [code, setCode] = useState((initialCode ?? '').toUpperCase());
  // The passcode of a private room (from its link, or typed), and whether the room was picked from the list.
  const [passcode, setPasscode] = useState((initialPasscode ?? '').toUpperCase().replace(/[^A-Z2-9]/g, ''));
  const [fromList, setFromList] = useState(false);
  const session = useSession();
  const account = useAccount();
  // Creating a room needs no name: a signed-in player is known by their own name, a guest by their random one.
  // Only someone joining from a link or a code is asked, with that name already filled in.
  const autoName = cleanPlayerName(
    session ? chosenDisplayName(account) || account?.displayName || account?.loginName || 'Player' : guestName(),
  ) || 'Player';
  const [name, setName] = useState(defaultName || autoName);
  const autoTried = useRef(false);
  const [autoFailed, setAutoFailed] = useState(false);
  const cleanName = cleanPlayerName(name);
  const cleanCode = code.replace(/[^A-Z2-9]/g, '');
  const [setup, setSetup] = useState<OnlineSetup | null>(null);
  const [bet, setBet] = useState(MIN_BET * 5);
  const [coinsOpen, setCoinsOpen] = useState(false);
  const { balance, guest, known } = useCoins();
  const betMessage = betProblem(bet, { guest, balance });
  // Joining: what the room's bet is, before the player commits.
  const roomBet = useRoomBet(step === 'join' ? cleanCode : null);
  const needsPasscode = roomBet?.visibility === 'private' && passcode.length !== CODE_LENGTH;
  // A room whose game has begun: the seats are taken, so a person comes in to watch.
  const watching = !!roomBet?.started && !!onWatch;
  const joinNote = roomBet?.bet
    ? ((): { text: string; blocked: boolean; needCoins?: boolean; needAccount?: boolean } => {
        const b = roomBet.bet!;
        if (b.guestRoom && !guest) return { text: t('This is a guest room (bet {n}). Sign out to join it.', { n: b.stake }), blocked: true };
        if (!b.guestRoom && guest) return { text: t('Bet: {n} coins each. As a guest you play for fun: no stake, no prize, no XP.', { n: b.stake }), blocked: false };
        if (!guest && known && balance < b.stake) return { text: t('Bet: {n} coins each. You have {m}.', { n: b.stake, m: balance }), blocked: true, needCoins: true };
        return { text: t('Bet: {n} coins each. Pot so far: {p}.', { n: b.stake, p: b.pot }), blocked: false };
      })()
    : null;

  // Opened from a link as a signed-in player: no name to type. Join with the account name as soon as the room's details are known.
  // (Only if something goes wrong does the name form appear.)
  const autoJoining = step === 'join' && !!initialCode && !!session && !autoFailed;
  useEffect(() => {
    if (!autoJoining || autoTried.current || busy || !account || !known || !roomBet || (joinNote?.blocked && !watching) || needsPasscode) return;
    autoTried.current = true;
    if (watching) onWatch!(cleanCode, autoName, passcode || undefined);
    else onJoin(cleanCode, autoName, passcode || undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoining, busy, account, known, roomBet, joinNote?.blocked, needsPasscode, watching]);
  useEffect(() => {
    if (autoTried.current && error && !busy) setAutoFailed(true);
  }, [error, busy]);
  useEffect(() => {
    if (autoJoining && ((joinNote?.blocked && !watching) || needsPasscode)) setAutoFailed(true); // show why (a guest room, not enough coins, or a passcode is needed)
  }, [autoJoining, joinNote?.blocked, needsPasscode, watching]);

  const back = () => {
    if (step === 'choose') onBack();
    else if (step === 'join' && initialCode) onBack();
    else if (step === 'create') setStep('setup');
    else if (step === 'join') setStep(fromList ? 'rooms' : 'code');
    else if (step === 'code') setStep('rooms');
    else setStep('choose');
  };

  return (
    <main className="online">
      <section className="online-card" aria-labelledby="online-title">
        <button type="button" className="online-back" onClick={back} aria-label={t('Back')}>
          <Ico name="back" size={18} />
        </button>
        {coinsOpen && <CoinsDialog onClose={() => setCoinsOpen(false)} onSignIn={onSignIn} />}

        {step === 'choose' && (
          <>
            <h1 id="online-title">{mode === 'team' ? t('Team Up online') : t('Play with friends')}</h1>
            <p className="online-lede">
              {mode === 'team'
                ? t('Create a team room and share it. Players join from their own devices, in teams.')
                : t('Each player plays from their own device. Create a room, then share it.')}
            </p>
            <div className="online-choices">
              <button type="button" className="online-choice" onClick={() => (session || !onSignIn ? setStep('setup') : onSignIn())}>
                <span className="online-choice-icon"><Ico name={session || !onSignIn ? 'plus' : 'logIn'} size={20} /></span>
                <span className="online-choice-text">
                  <span className="online-choice-title">{t('Create a room')}</span>
                <span className="online-choice-sub">{session || !onSignIn ? t('Get a code and a link to share') : t('Sign in to create a room')}</span>
                </span>
              </button>
              <button type="button" className="online-choice" onClick={() => { setFromList(true); setStep('rooms'); }}>
                <span className="online-choice-icon"><Ico name="logIn" size={20} /></span>
                <span className="online-choice-text">
                  <span className="online-choice-title">{t('Join a room')}</span>
                <span className="online-choice-sub">{t('See the open rooms')}</span>
                </span>
              </button>
            </div>
          </>
        )}

        {step === 'rooms' && (
          <div className="online-form">
            <h1 id="online-title">{t('Join a room')}</h1>
            <RoomList
              onPick={(room) => {
                setCode(room.code);
                setPasscode('');
                setFromList(true);
                setStep('join');
              }}
            />
            <button type="button" className="btn-secondary" onClick={() => { setFromList(false); setStep('code'); }}>
              {t('Have a code? Enter it')}
            </button>
          </div>
        )}

        {step === 'code' && (
          <form
            className="online-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (cleanCode.length === CODE_LENGTH) setStep('join');
            }}
          >
            <h1 id="online-title">{t('Room code')}</h1>
            <input
              className="online-code-input"
              aria-label={t('Room code')}
              value={code}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoFocus
              maxLength={CODE_LENGTH}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))}
            />
            <button type="submit" className="online-primary" disabled={cleanCode.length !== CODE_LENGTH}>
              {t('Continue')}
            </button>
          </form>
        )}

        {step === 'setup' && (
          <>
            <h1 id="online-title">{t('Set up the room')}</h1>
            <RoomSetup
              mode={mode}
              busy={busy}
              blocked={mode === 'standard' && !!betMessage}
              onContinue={(chosen) => {
                setSetup(chosen);
                onCreate(chosen, autoName, mode === 'standard' ? bet : undefined);
              }}
              extra={mode === 'standard' ? (
                <div className="bet-block">
                  <div className="bet-balance"><CoinIcon size={18} /> {guest ? t('Guests can bet up to {n} coins', { n: GUEST_COINS }) : t('You have {n} coins', { n: coinText(balance) })}</div>
                  <input
                    className="online-name-input bet-input"
                    aria-label={t('Bet in coins')}
                    inputMode="numeric"
                    value={Number.isFinite(bet) ? String(bet) : ''}
                    onChange={(e) => setBet(Number(e.target.value.replace(/[^0-9]/g, '')) || 0)}
                  />
                  <div className="bet-presets" role="group" aria-label={t('Quick bets')}>
                    {[10, 50, 100, 200, 500].map((n) => (
                      <button key={n} type="button" className={`theme-chip${bet === n ? ' is-on' : ''}`} aria-pressed={bet === n} onClick={() => setBet(n)}>
                        {n}
                      </button>
                    ))}
                  </div>
                  {betMessage && <p role="alert" className="online-error">{t(betMessage)}</p>}
                  {guest && bet > GUEST_COINS && onSignIn && (
                    <button type="button" className="btn-secondary" onClick={onSignIn}>{t('Create an account: get {n} coins', { n: WELCOME_COINS })}</button>
                  )}
                  {!guest && balance < MIN_BET && (
                    <button type="button" className="btn-secondary" onClick={() => setCoinsOpen(true)}>{t('Get more coins')}</button>
                  )}
                </div>
              ) : null}
            />
          </>
        )}

        {autoJoining && (
          <div className="online-form" role="status">
            <h1 id="online-title">{t('Join a room')}</h1>
            <p className="online-lede">{t('Connecting…')}</p>
          </div>
        )}

        {(step === 'create' || (step === 'join' && !autoJoining)) && (
          <form
            className="online-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cleanName || busy) return;
              if (step === 'create' && setup) onCreate(setup, cleanName, mode === 'standard' ? bet : undefined);
              else if (watching) onWatch!(cleanCode, cleanName, passcode || undefined);
              else onJoin(cleanCode, cleanName, passcode || undefined);
            }}
          >
            <h1 id="online-title">{step === 'create' ? t('Your name') : roomBet?.visibility === 'public' || !fromList ? (watching ? t('Watch a game') : t('Join a room')) : t('Private room')}</h1>
            <p className="online-lede">
              {step === 'create' ? t('This is how the other players will see you.') : t('Choose the name you want to play with.')}
            </p>
            {step === 'join' && roomBet?.visibility === 'private' && (
              <label className="passcode-field">
                <span className="setup-label"><Ico name="lock" size={14} /> {t('Passcode')}</span>
                <input
                  className="online-code-input passcode-input"
                  aria-label={t('Passcode')}
                  value={passcode}
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  maxLength={CODE_LENGTH}
                  autoFocus={!passcode}
                  onChange={(e) => setPasscode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))}
                />
              </label>
            )}
            {step === 'create' && mode === 'standard' && <p className="bet-summary"><CoinIcon size={16} /> {t('Bet: {n} coins each', { n: bet })}</p>}
            {step === 'join' && joinNote && <p className={`bet-summary${joinNote.blocked ? ' is-blocked' : ''}`}><CoinIcon size={16} /> {joinNote.text}</p>}
            {step === 'join' && joinNote?.needCoins && <button type="button" className="btn-secondary" onClick={() => setCoinsOpen(true)}>{t('Get more coins')}</button>}
            {step === 'join' && joinNote?.needAccount && onSignIn && <button type="button" className="btn-secondary" onClick={onSignIn}>{t('Create an account: get {n} coins', { n: WELCOME_COINS })}</button>}
            {step === 'join' && !session && onSignIn && (
              <button type="button" className="btn-secondary" onClick={() => { try { window.sessionStorage.setItem(PENDING_ROOM, passcode ? `${cleanCode}&pass=${passcode}` : cleanCode); } catch { /* private mode: they just join as a guest */ } onSignIn(); }}>
                {t('Sign in to play with your account name')}
              </button>
            )}
            <input
              className="online-name-input"
              aria-label={t('Your name')}
              value={name}
              maxLength={MAX_NAME_LENGTH}
              autoComplete="nickname"
              autoFocus
              placeholder={t('Name')}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="online-primary" disabled={!cleanName || busy || (step === 'join' && (((!!joinNote?.blocked && !watching) || needsPasscode) || (!roomBet && import.meta.env.MODE !== 'test')))}>
              {busy ? <><span className="btn-spinner" aria-hidden="true" />{t('Connecting…')}</> : step === 'create' ? t('Create room') : watching ? t('Watch game') : roomBet?.bet ? t('Join for {n} coins', { n: roomBet.bet.stake }) : t('Join room')}
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className="online-error">
            {tError(error)}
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
  const [copied, setCopied] = useState<'code' | 'link' | 'share' | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const session = useSession();
  useWakeLock(loadSettings().keepAwake !== false); // waiting for players: do not let the phone go dark
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => transport.subscribeToUpdates((u) => setUpdate(u)), [transport]);

  const lobby = update?.lobby;
  // A private room shows its passcode (not its code); a public room shows neither. The link carries both for whoever opens it.
  const passcode = update?.visibility === 'private' ? update.passcode ?? null : null;
  const isPrivate = update?.visibility === 'private';
  const shareLink = passcode ? `${link}&pass=${passcode}` : link;
  // The stake leaves the balance when this player joins; read it again whenever the pot changes.
  const potNow = update?.bet?.pot;
  useEffect(() => {
    if (potNow !== undefined) void refreshCoins();
  }, [potNow]);
  // Someone in a lobby is one person in play: the live count includes them.
  usePresenceBeat(apiBase, lobby?.teamMode ? 'team-online' : 'online', 1, true);

  // The room starts when the host starts it. Everyone then moves to their seat in the game.
  const mySeatInGame = lobby?.started ? (lobby.seatOf[seat ?? 0] ?? null) : null;
  useEffect(() => {
    if (mySeatInGame !== null && mySeatInGame >= 0) readyRef.current(mySeatInGame);
  }, [mySeatInGame]);

  /** Opens the share sheet (WhatsApp and the rest) with the room link; where there is none, the link is copied. */
  const share = async () => {
    const result = await shareRoom(shareLink, roomId, passcode);
    if (result === 'copied') {
      setCopied('share');
      setTimeout(() => setCopied(null), 1600);
    }
  };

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
        <h1 id="lobby-title">{t('Connecting…')}</h1>
      </LobbyBoard>
    );
  }

  const joinedPlayers = lobby.players.filter((p) => p.joined);
  const everyoneHere = joinedPlayers.length === lobby.players.length;
  const isHost = seat === lobby.host;
  // Team Up needs two teams with players; standard needs two players.
  const teamsWithPlayers = lobby.slots.filter((slot) => slot.some((p) => lobby.players[p]?.joined)).length;
  const showInvite = isHost || lobby.players.length > 2;
  const canStart = lobby.teamMode ? teamsWithPlayers >= 2 : joinedPlayers.length >= 2;

  return (
    <LobbyBoard>
      <p className="lobby-kicker">{lobby.teamMode ? t('Team Up room') : t('Online room')}</p>
      <h1 id="lobby-title" className="lobby-title">
        {everyoneHere ? t('Everyone is here') : t('Waiting for others to join')}
      </h1>
      {update?.bet && (
        <p className="bet-summary lobby-bet">
          <CoinIcon size={16} /> {t('Bet: {n} coins each', { n: update.bet.stake })} · {t('Pot')}: <b>{update.bet.pot.toLocaleString()}</b>
          {update.bet.guestRoom && <small> · {t('guest room')}</small>}
        </p>
      )}
      <p className="lobby-lede">
        {t('{n} of {total} joined.', { n: joinedPlayers.length, total: lobby.players.length })}
        {lobby.teamMode ? ` ${t('Move yourself to the team you want.')}` : ''}
      </p>

      {/* Two players: only the host invites (the other player is already here). More than two: everyone can invite. */}
      {showInvite && (
        <div className="lobby-invite">
          {isPrivate && passcode && (
            <div className="lobby-code">
              <span className="lobby-code-label"><Ico name="lock" size={14} /> {t('Passcode')}</span>
              <span className="lobby-code-value" aria-label={t('Passcode {code}', { code: passcode })}>{passcode}</span>
              <button type="button" className="online-ghost" onClick={() => copy('code', passcode)}>
                {copied === 'code' ? t('Copied') : t('Copy passcode')}
              </button>
            </div>
          )}
          <div className="lobby-invite-row">
            <button type="button" className="online-ghost lobby-copy-link" onClick={() => copy('link', shareLink)}>
              {copied === 'link' ? t('Link copied') : t('Copy link')}
            </button>
            <button type="button" className="online-ghost lobby-share" onClick={() => void share()}>
              <Ico name="share" size={16} /> {copied === 'share' ? t('Link copied') : t('Share')}
            </button>
          </div>
        </div>
      )}

      {lobby.teamMode ? (
        <TeamBoard
          layout={{ teamSize: lobby.teamSize, slots: lobby.slots }}
          chips={lobby.players.map((p) => ({
            player: p.index,
            label: p.joined ? (p.name ?? `Player ${p.index + 1}`) : t('Open seat'),
            short: p.joined ? (p.name ?? '?').trim().charAt(0).toUpperCase() || '?' : '',
            open: !p.joined,
          }))}
          canMove={(player) => player === seat && !lobby.started}
          onMove={(player, toSlot) => transport.moveLobbyPlayer?.(player, toSlot)}
        />
      ) : (
        <ul className="lobby-players" aria-label={t('Players')}>
          {lobby.players.map((p) => (
            <li key={p.index} className={p.joined ? 'is-joined' : ''}>
              <span className="lobby-avatar" aria-hidden="true">{p.joined ? (p.name ?? '?').trim().charAt(0).toUpperCase() : '·'}</span>
              <span className="lobby-name">{p.joined ? p.name : t('Waiting…')}</span>
              {seat === p.index && <span className="online-seat-tag">{t('You')}</span>}
            </li>
          ))}
        </ul>
      )}

      {isHost ? (
        <>
          <button type="button" className="online-primary lobby-start" disabled={!canStart} onClick={() => transport.startLobbyGame?.()}>
            {canStart ? t(joinedPlayers.length === 1 ? 'Start game with {n} player' : 'Start game with {n} players', { n: joinedPlayers.length }) : t('Start game')}
          </button>
          {!canStart && <p className="lobby-lede">{lobby.teamMode ? t('Needs players in 2 teams.') : t('Needs 2 players.')}</p>}
        </>
      ) : (
        <p className="lobby-lede">{t('Waiting for the host to start the game.')}</p>
      )}
      {session && (
        <button type="button" className="online-ghost lobby-invite-friends" onClick={() => setInviteOpen(true)}>
          <Ico name="users" size={16} /> {t('Invite friends')}
        </button>
      )}
      {inviteOpen && <InviteFriendsDialog roomId={passcode ? `${roomId}:${passcode}` : roomId} onClose={() => setInviteOpen(false)} />}
      <button type="button" className="online-ghost online-leave" onClick={() => { onLeave(); setTimeout(() => void refreshCoins(), 1200); }}>
        {t('Leave room')}
      </button>
    </LobbyBoard>
  );
}
