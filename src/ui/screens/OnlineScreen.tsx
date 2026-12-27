import { useEffect, useRef, useState } from 'react';
import { cleanPlayerName, MAX_NAME_LENGTH } from '../../game/playerConfig';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import type { OnlineSetup } from '../../net/protocol';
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

type EntryStep = 'choose' | 'setup' | 'bet' | 'create' | 'code' | 'join';

export interface OnlineEntryProps {
  /** A room code from the invite link, if the page was opened with one. */
  initialCode: string | null;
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
  onJoin: (code: string, name: string) => void;
  /** Watch a game that has started, without playing. */
  onWatch?: (code: string, name: string) => void;
  onBack: () => void;
}

const CODE_LENGTH = 6;

/** The bet of a room, asked from the server once a full code is typed. */
/** The room a guest was about to join when they chose to sign in: after signing in they come back to it. */
export const PENDING_ROOM = 'chintapikkala.pendingRoom';

function useRoomBet(code: string | null): { bet: BetView | null } | null {
  const [info, setInfo] = useState<{ code: string; bet: BetView | null } | null>(null);
  useEffect(() => {
    if (!code || code.length !== CODE_LENGTH || typeof fetch === 'undefined' || import.meta.env.MODE === 'test') return;
    let alive = true;
    fetch(`${API_BASE}/api/rooms/${code}/info`)
      .then((r) => (r.ok ? (r.json() as Promise<{ bet?: BetView | null }>) : null))
      .then((d) => alive && d && setInfo({ code, bet: d.bet ?? null }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [code]);
  return info && info.code === code ? { bet: info.bet } : null;
}

export function OnlineEntry({ initialCode, busy, error, mode, defaultName = '', onCreate, onJoin, onWatch, onBack, onSignIn }: OnlineEntryProps) {
  const [step, setStep] = useState<EntryStep>(initialCode ? 'join' : 'choose');
  const [code, setCode] = useState((initialCode ?? '').toUpperCase());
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
  const { balance, guest } = useCoins();
  const betMessage = betProblem(bet, { guest, balance });
  // Joining: what the room's bet is, before the player commits.
  const roomBet = useRoomBet(step === 'join' ? cleanCode : null);
  const joinNote = roomBet?.bet
    ? ((): { text: string; blocked: boolean; needCoins?: boolean; needAccount?: boolean } => {
        const b = roomBet.bet!;
        if (b.guestRoom && !guest) return { text: t('This is a guest room (bet {n}). Sign out to join it.', { n: b.stake }), blocked: true };
        if (!b.guestRoom && guest) return { text: t('Bet: {n} coins each. As a guest you play for fun: no stake, no prize, no XP.', { n: b.stake }), blocked: false };
        if (!guest && balance < b.stake) return { text: t('Bet: {n} coins each. You have {m}.', { n: b.stake, m: balance }), blocked: true, needCoins: true };
        return { text: t('Bet: {n} coins each. Pot so far: {p}.', { n: b.stake, p: b.pot }), blocked: false };
      })()
    : null;

  // Opened from a link as a signed-in player: no name to type. Join with the account name as soon as the room's details are known.
  // (Only if something goes wrong does the name form appear.)
  const autoJoining = step === 'join' && !!initialCode && !!session && !autoFailed;
  useEffect(() => {
    if (!autoJoining || autoTried.current || busy || !account || !roomBet || joinNote?.blocked) return;
    autoTried.current = true;
    onJoin(cleanCode, autoName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoining, busy, account, roomBet, joinNote?.blocked]);
  useEffect(() => {
    if (autoTried.current && error && !busy) setAutoFailed(true);
  }, [error, busy]);
  useEffect(() => {
    if (autoJoining && joinNote?.blocked) setAutoFailed(true); // show why (a guest room, or not enough coins)
  }, [autoJoining, joinNote?.blocked]);

  const back = () => {
    if (step === 'choose') onBack();
    else if (step === 'join' && initialCode) onBack();
    else if (step === 'create') setStep(mode === 'standard' ? 'bet' : 'setup');
    else if (step === 'bet') setStep('setup');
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
            <h1 id="online-title">{mode === 'team' ? t('Team Up online') : t('Play online')}</h1>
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
              <button type="button" className="online-choice" onClick={() => setStep('code')}>
                <span className="online-choice-icon"><Ico name="logIn" size={20} /></span>
                <span className="online-choice-text">
                  <span className="online-choice-title">{t('Join a room')}</span>
                <span className="online-choice-sub">{t('Enter the code you were sent')}</span>
                </span>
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
            <p className="online-lede">{mode === 'team' ? t('Choose the players and the team size.') : t('Choose how many players.')}</p>
            <RoomSetup
              mode={mode}
              busy={busy}
              onContinue={(chosen) => {
                setSetup(chosen);
                if (mode === 'standard') setStep('bet');
                else onCreate(chosen, autoName, undefined);
              }}
            />
          </>
        )}


        {step === 'bet' && (
          <form
            className="online-form bet-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!betMessage && setup) onCreate(setup, autoName, bet);
            }}
          >
            <h1 id="online-title">{t('Set the bet')}</h1>
            <p className="online-lede">{t('Every player puts in the same coins. The first player to finish wins the pot.')}</p>
            <div className="bet-balance"><CoinIcon size={18} /> {t('You have {n} coins', { n: coinText(balance) })}{guest && <small> · {t('guest: up to {n}', { n: GUEST_COINS })}</small>}</div>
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
            <button type="submit" className="online-primary" disabled={!!betMessage}>{t('Continue')}</button>
          </form>
        )}

        {autoJoining && (
          <div className="online-form" role="status">
            <h1 id="online-title">{t('Join {code}', { code: cleanCode })}</h1>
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
              else onJoin(cleanCode, cleanName);
            }}
          >
            <h1 id="online-title">{step === 'create' ? t('Your name') : t('Join {code}', { code: cleanCode })}</h1>
            <p className="online-lede">
              {step === 'create' ? t('This is how the other players will see you.') : t('Choose the name you want to play with.')}
            </p>
            {step === 'create' && mode === 'standard' && <p className="bet-summary"><CoinIcon size={16} /> {t('Bet: {n} coins each', { n: bet })}</p>}
            {step === 'join' && joinNote && <p className={`bet-summary${joinNote.blocked ? ' is-blocked' : ''}`}><CoinIcon size={16} /> {joinNote.text}</p>}
            {step === 'join' && joinNote?.needCoins && <button type="button" className="btn-secondary" onClick={() => setCoinsOpen(true)}>{t('Get more coins')}</button>}
            {step === 'join' && joinNote?.needAccount && onSignIn && <button type="button" className="btn-secondary" onClick={onSignIn}>{t('Create an account: get {n} coins', { n: WELCOME_COINS })}</button>}
            {step === 'join' && !session && onSignIn && (
              <button type="button" className="btn-secondary" onClick={() => { try { window.sessionStorage.setItem(PENDING_ROOM, cleanCode); } catch { /* private mode: they just join as a guest */ } onSignIn(); }}>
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
            <button type="submit" className="online-primary" disabled={!cleanName || busy || (step === 'join' && !!joinNote?.blocked)}>
              {busy ? t('Connecting…') : step === 'create' ? t('Create room') : roomBet?.bet ? t('Join for {n} coins', { n: roomBet.bet.stake }) : t('Join room')}
            </button>
            {step === 'join' && onWatch && (
              <button type="button" className="btn-secondary watch-btn" disabled={!cleanName || busy} onClick={() => onWatch(cleanCode, cleanName)}>
                👁 {t('Watch this game instead')}
              </button>
            )}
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
    const result = await shareRoom(link, roomId);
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
          <div className="lobby-code">
            <span className="lobby-code-value" aria-label={t('Room code {code}', { code: roomId })}>{roomId}</span>
            <button type="button" className="online-ghost" onClick={() => copy('code', roomId)}>
              {copied === 'code' ? t('Copied') : t('Copy code')}
            </button>
          </div>
          <div className="lobby-invite-row">
            <button type="button" className="online-ghost lobby-copy-link" onClick={() => copy('link', link)}>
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
      {inviteOpen && <InviteFriendsDialog roomId={roomId} onClose={() => setInviteOpen(false)} />}
      <button type="button" className="online-ghost online-leave" onClick={() => { onLeave(); setTimeout(() => void refreshCoins(), 1200); }}>
        {t('Leave room')}
      </button>
    </LobbyBoard>
  );
}
