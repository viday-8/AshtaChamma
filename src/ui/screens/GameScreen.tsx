import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HOME_SIDE_TURNS, HOME_SIDES, type HomeSide } from '../../game/boardConfig';
import type { SeatConfig } from '../../game/playerConfig';
import { normaliseTurns } from '../../game/coords';
import { Board, coinPoint, type BoardSeat } from '../Board';
import { rotatePoint } from '../boardGeometry';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { applyFeedbackSettings, play as playSound, playClip, preloadClips } from '../sound';
import { t } from '../../i18n';
import { openFeedback } from '../FeedbackDialog';
import { GameSettingsSheet } from '../GameSettingsSheet';
import { MenuItem } from '../MenuItems';
import { startPlayTimer, track } from '../../diagnostics/analytics';
import { StatIcon } from '../StatIcon';
import { setGameActive } from '../gameActive';
import { fetchDaily, recordFinishedGame, recordPracticeGame } from '../../account/account';
import { formatClock, gameElapsedMs, gameSeconds } from '../../game/gameClock';
import { anonymiseLine, describeGame, describeOptions, describeSituation, recordStep, setClockProvider, setSnapshotProvider } from '../../diagnostics/stepLog';
import { setReportContext } from '../../diagnostics/report';
import { useGameSounds } from '../useGameSounds';
import { coinsYetToDraw, legalOptions } from '../../game/movementEngine';
import { chooseBotAction, chooseBotThrow } from '../../game/botEngine';
import { actionForMove } from '../../game/movementEngine';

import { throwKind, rollSeeds } from '../../game/seedEngine';
import { ThrowField } from '../ThrowField';
import { PlayerCard } from '../PlayerCard';
import { useWakeLock } from '../wakeLock';
import { getSession } from '../../admin/session';
import { OnlineChat } from '../OnlineChat';
import { SeatPicture } from '../SeatPicture';
import { StartBriefing, modeBlurb } from '../StartBriefing';
import { KillFx, killWord } from '../KillFx';
import { NameCrown, PotBadge } from '../Coins';
import { refreshCoins } from '../../account/coins';
import { useSiteTheme } from '../../theme/siteThemeStore';
import { DoomsdayFx } from '../../theme/DoomsdayFx';
import { decreeFor, heroOf } from '../../theme/heroes';
import { HomeIcon } from '../ScreenBar';
import { VIEW } from '../boardGeometry';
import { buildSeedLayout, launchFromHome, type SeedLayout } from '../throwLayout';
import { CentreCelebration } from '../CentreCelebration';
import { usedThrows } from '../../game/turnSequence';
import { commentate } from '../../game/commentary';
import { gameAwards } from '../../game/awards';
import { BADGES, badgesOfSeat, isRevengeKill } from '../../game/badges';
import { notify } from '../toastBus';
import { shareRoom } from '../shareRoom';
import { getCatalog, loadCatalog, useCatalog } from '../../catalog/catalogStore';
import { GameOverScreen } from '../GameOverScreen';
import { easedStepMs } from '../stepEase';
import { gameXp, withBoost, xpEvents } from '../../game/xp';
import { isScored, isTimed, pointEvents, pointsOf, rankByPoints, seatTimeMs, timeLimitMs } from '../../game/points';
import { loadBroadcast, useBroadcast } from '../../net/broadcast';
import { loadXpBoost, useXpBoost } from '../../net/xpBoost';
import { quipsFor } from '../../game/quips';
import { refreshAccount, useAccount } from '../../account/account';
import { usePresenceBeat } from '../../net/presence';
import { AttackFx, ReactionBadges, ReactionTray } from '../Reactions';
import { lineFor } from '../../game/botPersona';
import { START_CALLOUTS, calloutsFor, type CalloutState } from '../../game/callouts';
import { voiceShowMs } from '../../catalog/gifTiming';
import { REACTION_SHOW_MS, attackIcon, type AttackKind, type Reaction, type ReactionEvent } from '../../game/reactions';
import { ConfirmDialog } from '../ConfirmDialog';
import { RulePopup, RulesSheet } from '../RulesList';
import { appendHistory, clearGame, loadSettings, saveGame, saveSettings, type Settings } from '../../persist/store';
import { SEAT_COLORS } from '../../game/playerConfig';
import { forgetActiveRoom } from '../../net/activeRoom';
import { INACTIVE_MS, PAUSED_MAX_MS } from '../../game/inactivity';
import { activeMemberIndex } from '../../game/teamSeats';
import type { Coin, GameConfig, GameState, LogEntry, Move } from '../../game/types';
import { tCommentary, tError, tLog } from '../../i18n/logText';
import { LayoutEditor, LayoutStyle } from '../LayoutEditor';
import { useLayoutSync } from '../../account/layoutSync';

export interface GameScreenProps {
  transport: GameTransport;
  mode: 'local' | 'online';
  /** Online only: the seat this browser controls. */
  mySeat: number | null;
  /** Online Team Up: which player in the room this browser is (teammates take turns, so the seat alone is not enough). */
  myPlayer?: number | null;
  settings: Settings;
  inviteLink?: string | null;
  onHome: () => void;
  onNewGame: () => void;
  /** Pass and play: play again with the same players and rules. */
  onRematch?: (config: GameConfig) => void;
  /** Developer tools, shown inside the menu (development builds only). */
  devItems?: React.ReactNode;
  /** True while the game animates away for a new game. */
  leaving?: boolean;
  /** The room server address (for the live player count). */
  apiBase?: string;
  /** Pass and play: how many people are on this device (a Team Up game counts every player). */
  presencePlayers?: number;
  /** Opens the sign-in screen (a guest is invited to sign in at the end of a game). */
  onSignIn?: () => void;
  /** Online: this device only watches the game (no seat, no moves; chat only). */
  spectating?: boolean;
}

interface Anim {
  coinId: string;
  index: number;
  target: number;
  /** Where the walk began (for easing: slow start, quick middle, slow end). */
  from?: number;
  /** Time per cell (ms). A coin walking home after a kill moves faster. */
  stepMs?: number;
}

/** A kill, from the moment the killer's coin reaches the cell until the killed coin is home. */
interface KillEvent {
  id: number;
  seat: number;
  streak: number;
  /** A revenge kill: the victim had killed more of the killer's coins than the killer had of theirs. */
  revenge: boolean;
  /** The killed coin as it was on the track, before the kill. */
  victim: Coin;
  /** waiting: the killer's coin is still walking. pop: the word is on screen. walk: the victim walks home. */
  stage: 'waiting' | 'pop' | 'walk';
  /** Screen position (px) of the cell where the kill happened, set when the word pops up. */
  x: number;
  y: number;
}

const WALK_HOME_STEP_MS = 45;

const STEP_MS = 70;
/** Seconds after the throw, with no coin moved, before the game reminds the player to move. */
export const MOVE_REMINDER_MS = 5000;

/** Already running as an installed app (home-screen icon): the browser bars are gone, so it is full screen. */
function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

/** iPhone (and iPad in a desktop-style browser): Safari there cannot make a page full screen, only an installed app can. */
function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
/** Time a player has to throw once the Throw button appears. After this, the game throws for them. */
export const THROW_TIMEOUT_MS = 15000;
/** The waiting timer (throw and move) only starts after this much quiet time. */
export const TIMER_GRACE_MS = 5000;
/** Most throw numbers shown beside a home at once; a longer run shows "+N" for the earlier ones. */
const MAX_SEQUENCE_SHOWN = 6;
/** The strip beside a left or right home is short, so it shows fewer. */
const MAX_SEQUENCE_SHOWN_SIDE = 3;
/** Time from a throw until the seeds have landed, bounced and reached the tray. */
const SETTLE_MS = 1200;
/** Seconds from a throw until the seeds hit the ground (the clatter is timed to it). */
const SEEDS_LAND_S = 0.9;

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
  // Pass and play never turns the board: the first player is drawn at the bottom for the whole game.
  if (mode === 'local') {
    const first = state.config.seats[0]?.side ?? 'bottom';
    return normaliseTurns(HOME_SIDE_TURNS.bottom - HOME_SIDE_TURNS[first]);
  }
  const side = state.config.seats[viewerSeatOf(state, mode, mySeat)]?.side ?? 'bottom';
  return normaliseTurns(HOME_SIDE_TURNS.bottom - HOME_SIDE_TURNS[side]);
}

/**
 * Phones and tablets tall enough: the four player boxes sit in the four corners, above and below the board
 * (see the corner layout in index.css). Very short screens keep the names beside the board.
 */
const CORNER_QUERY = '(max-width: 899px) and (min-height: 480px), (min-width: 900px) and (orientation: portrait)';
function useCornerLayout(): boolean {
  const supported = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  const [match, setMatch] = useState(() => (supported ? window.matchMedia(CORNER_QUERY).matches : false));
  useEffect(() => {
    if (!supported) return;
    const mq = window.matchMedia(CORNER_QUERY);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [supported]);
  return match;
}

/**
 * Online: may this browser play the current turn? A Team Up team shares one seat, but its members take
 * turns, so only the member whose turn it is may throw or move.
 */
function memberMayAct(state: GameState, mySeat: number | null, myPlayer: number | null): boolean {
  if (mySeat === null || mySeat !== state.currentSeat) return false;
  const cfg = state.config.seats[state.currentSeat];
  if (!state.config.teamMode || !cfg?.memberIds || cfg.memberIds.length < 2 || myPlayer === null) return true;
  return cfg.memberIds[activeMemberIndex(cfg, state.teamTurns, state.currentSeat)] === myPlayer;
}

/** How many of a seat's coins are at the centre. */
function finishedBySeat(state: GameState, seat: number): number {
  return state.coins.filter((c) => c.seat === seat && c.state === 'FINISHED').length;
}

export function GameScreen({ transport, mode, mySeat, myPlayer = null, settings, inviteLink: baseInviteLink, onHome, onNewGame, onRematch, leaving = false, devItems, apiBase, presencePlayers, onSignIn, spectating = false }: GameScreenProps) {
  useCatalog();
  const siteTheme = useSiteTheme();
  const cornerLayout = useCornerLayout();
  const [update, setUpdate] = useState<RoomUpdate | null>(null);
  // A private room's link carries its passcode too.
  const inviteLink = baseInviteLink && update?.passcode ? `${baseInviteLink}&pass=${update.passcode}` : baseInviteLink;
  /** The username whose profile card is open (online: tap an opponent's name). */
  const [cardOf, setCardOf] = useState<{ username: string; rect: DOMRect } | null>(null);
  // A bet game has paid its prizes: read the new balance.
  const prizesPaid = !!update?.bet?.payouts;
  useEffect(() => {
    if (prizesPaid) void refreshCoins();
  }, [prizesPaid]);
  const [error, setError] = useState<string | null>(null);
  const [editingLayout, setEditingLayout] = useState(false);
  const [layoutVersion, setLayoutVersion] = useState(0);
  useLayoutSync(() => setLayoutVersion((v) => v + 1));
  const [menuOpen, setMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFullscreenTip, setShowFullscreenTip] = useState(false);
  const fullscreenTipShownRef = useRef(false);
  const screenRef = useRef<HTMLElement>(null);
  /** How far this device's clock is from the server's (online), in milliseconds. */
  const clockOffset = useRef(0);
  const [showSettings, setShowSettings] = useState(false);
  /** The Rules sheet: null = closed, 0 = open at the top, n = open at rule n. */
  const [rulesFocus, setRulesFocus] = useState<number | null>(null);
  const [rulesAll, setRulesAll] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => loadSettings().sound !== false);
  const [showPaths, setShowPaths] = useState(() => loadSettings().showPaths !== false);
  const togglePaths = () => {
    const on = !showPaths;
    setShowPaths(on);
    saveSettings({ ...loadSettings(), showPaths: on });
  };
  /** A question waiting for the player's answer in the game's own dialog (see ConfirmDialog). */
  const [askConfirm, setAskConfirm] = useState<'home' | 'new' | null>(null);
  useEffect(() => {
    if (leaving) setMenuOpen(false);
  }, [leaving]);
  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(document.fullscreenElement === screenRef.current);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);
  const toggleFullscreen = async () => {
    setShowFullscreenTip(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (screenRef.current?.requestFullscreen) await screenRef.current.requestFullscreen();
      else if (isStandalone()) notify(t('You are already playing full screen.'), 'info');
      else if (isIos()) notify(t('On iPhone, add the game to your Home Screen for full screen: tap Share, then Add to Home Screen. Then open it from the icon.'), 'info');
      else setError(t('Fullscreen is not available in this browser.'));
    } catch {
      setError(t('Fullscreen is not available in this browser.'));
    }
  };
  const [anim, setAnim] = useState<Anim | null>(null);
  /** The last action sent, with the game version it was for (see send). */
  const lastSentRef = useRef({ key: '', at: 0 });
  /** The kill in progress, if any (see KillEvent). */
  const [kill, setKill] = useState<KillEvent | null>(null);
  /** The latest throw as shown on the board (display only). id restarts the animation. */
  const [throwView, setThrowView] = useState<{ id: number; seeds: SeedLayout[]; value: number; kind: 'normal' | 'power' | null; seat: number | null } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /** The board area: a kill's word is placed on the cell it happened on. */
  const boardRef = useRef<HTMLElement>(null);
  /** Where the stage and board are on screen (px), so seeds can rest in the free space beside each home. */
  const [layout, setLayout] = useState<{ w: number; h: number; ox: number; oy: number; s: number } | null>(null);
  /** The id of the last throw drawn with seeds. Compared by id: online updates are new objects each time. */
  const lastThrowIdRef = useRef<number | null>(null);
  const prevCoinsRef = useRef<Coin[] | null>(null);
  const savedOverGameRef = useRef(false);
  /** Accumulated board angle, so the board always turns the short way round. */
  const viewDegRef = useRef(0);

  /** The newest state from the game. Actions and saves always use this one. */
  const liveState: GameState | null = update?.state ?? null;
  const liveStateRef = useRef(liveState);
  liveStateRef.current = liveState;
  // Get the voice clips ready, so one plays the moment it is needed.
  useEffect(() => {
    preloadClips();
    void loadCatalog();
  }, []);
  /** The throw whose seeds have finished settling. Until then, its number stays hidden. */
  const [settledThrowId, setSettledThrowId] = useState<number | null>(null);
  /** The board and numbers shown on screen. It lags behind while the seeds are in the air. */
  const [shownState, setShownState] = useState<GameState | null>(null);
  // While the game runs, the server counts the people in it (see presence.ts).
  const teamGame = !!liveState?.config.teamMode;
  usePresenceBeat(
    apiBase,
    mode === 'local' ? (teamGame ? 'team-local' : 'local') : teamGame ? 'team-online' : 'online',
    mode === 'local' ? (presencePlayers ?? liveState?.config.seats.filter((seat) => seat.kind === 'human').length ?? 0) : 1,
    !spectating && !!liveState && liveState.phase !== 'GAME_OVER', // someone watching is not a player in play
  );
  // The screen stays bright while a game is on (not once it is over). Can be turned off in Settings.
  useWakeLock(settings.keepAwake !== false && !!liveState && liveState.phase !== 'GAME_OVER');
  const liveThrow = liveState?.lastThrow ?? null;
  const liveThrowId = liveThrow?.id ?? null;
  // A throw is "new" only when its id changes, not when an unrelated update repeats it.
  const holding = !!liveThrow && !!liveThrow.faces && liveThrowId !== settledThrowId;
  const state: GameState | null = holding && shownState ? shownState : liveState;

  useEffect(() => {
    if (
      !liveState ||
      liveState.phase === 'GAME_OVER' ||
      fullscreenTipShownRef.current ||
      isStandalone() ||
      (typeof screenRef.current?.requestFullscreen !== 'function' && !isIos())
    ) return;
    fullscreenTipShownRef.current = true;
    setShowFullscreenTip(true);
  }, [liveState]);

  useEffect(() => {
    if (!showFullscreenTip) return;
    const timer = window.setTimeout(() => setShowFullscreenTip(false), 8000);
    return () => window.clearTimeout(timer);
  }, [showFullscreenTip]);

  // Show the new state once the seeds have settled.
  useEffect(() => {
    if (!holding) return;
    const t = setTimeout(() => {
      setSettledThrowId(liveThrowId);
      setShownState(liveState);
    }, prefersReducedMotion() ? 0 : SETTLE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveThrowId, holding]);

  useEffect(() => {
    if (!holding && liveState) setShownState(liveState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState, holding]);

  const onHomeRef = useRef(onHome);
  onHomeRef.current = onHome;

  // Pass and play: a game nobody touches for 2 minutes is closed (10 minutes if it is paused).
  const lastTouchRef = useRef(Date.now());
  const liveForIdleRef = useRef<GameState | null>(null);
  liveForIdleRef.current = liveState;
  useEffect(() => {
    if (mode !== 'local') return;
    const touch = () => {
      lastTouchRef.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      const st = liveForIdleRef.current;
      if (!st || st.phase === 'GAME_OVER') return;
      const limit = st.paused ? PAUSED_MAX_MS : INACTIVE_MS;
      if (Date.now() - lastTouchRef.current > limit) {
        clearGame();
        notify(t('The game was closed after 2 minutes of inactivity.'), 'info');
        onHomeRef.current();
      }
    }, 5000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      clearInterval(timer);
    };
  }, [mode]);

  // Subscribe to the transport.
  useEffect(() => {
    const unsubUpdates = transport.subscribeToUpdates((u) => {
      // Online: remember how far this device's clock is from the server's, so the game clock agrees.
      if (typeof u.serverNow === 'number') clockOffset.current = u.serverNow - Date.now();
      setUpdate(u);
      setError(null);
    });
    const unsubErrors = transport.subscribeToErrors((message) => setError(tError(message)));
    const unsubClosed = transport.subscribeToClosed?.((reason) => {
      notify(t(reason), 'info');
      onHomeRef.current();
    });
    const current = transport.currentState();
    if (current) {
      // Keep the room update the subscription just replayed (it carries the bet); this is only a fallback.
      setUpdate((prev) => prev ?? { state: current, claimedSeats: [], waitingFor: [] });
    }
    return () => {
      unsubUpdates();
      unsubErrors();
      unsubClosed?.();
    };
  }, [transport]);

  // A new throw (by anyone) is drawn with the seeds the engine actually used.
  useEffect(() => {
    const thrown = liveState?.lastThrow ?? null;
    if (!thrown || !thrown.faces || thrown.id === undefined || thrown.id === lastThrowIdRef.current) return;
    lastThrowIdRef.current = thrown.id;
    setThrowView((prev) => ({
      id: (prev?.id ?? 0) + 1,
      seeds: buildSeedLayout(thrown.faces!.map((f) => f === 'bright')),
      value: thrown.value,
      kind: throwKind(thrown.value),
      seat: thrown.seat ?? null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.lastThrow]);

  // While a game is on, the "new version" notice waits.
  const inPlay = !!liveState && liveState.phase !== 'GAME_OVER';
  useEffect(() => { setGameActive(inPlay); return () => setGameActive(false); }, [inPlay]);

  // XP exists only in online games, for signed-in seats. Bot and pass-and-play games give none.
  // Against bots, a signed-in player (the only human at the table) earns XP and levels up too; a guest never does.
  const myAccount = useAccount();
  const boost = useXpBoost();
  useEffect(() => { void loadXpBoost(); }, []);
  const humanSeats = (liveState?.config.seats ?? []).filter((x) => x.kind === 'human').map((x) => x.seat);
  const botGameSeat = mode === 'local' && !!myAccount && humanSeats.length === 1 && (liveState?.config.seats.length ?? 0) > 1 ? humanSeats[0] : null;
  /** The seat whose XP this screen's player sees as their own total. */
  const xpMe = mode === 'online' ? mySeat : botGameSeat;
  // The seats with a signed-in player. Remembered once known, so one update without the list (a reconnect, a restart) never
  // makes the XP vanish; and a signed-in player's own seat always counts.
  const knownSeatUsers = useRef<Record<number, string>>({});
  if (update?.seatUsers && Object.keys(update.seatUsers).length > 0) knownSeatUsers.current = update.seatUsers;
  const onlineXpSeats = new Set(Object.keys(knownSeatUsers.current).map(Number));
  if (mode === 'online' && mySeat !== null && myAccount) onlineXpSeats.add(mySeat);
  const xpSeatList: number[] = mode === 'online' ? [...onlineXpSeats] : botGameSeat !== null ? [botGameSeat] : [];
  const xpSeatKey = xpSeatList.join(',');

  // While the game is on, "+3 XP" floats beside the name of whoever just earned some (no reason given, just the number).
  const [xpPops, setXpPops] = useState<{ id: number; seat: number; xp: number; pts?: boolean }[]>([]);
  const xpPopId = useRef(0);
  /** What this player has earned so far in this game (added to the account total they started with). */
  const [myGain, setMyGain] = useState(0);
  // The running total survives a page reload (kept for this tab only, under this game's start time).
  const gainKey = liveState?.startedAt ? `chintapikkala.xpgain.${liveState.startedAt}` : null;
  const gainLoaded = useRef<string | null>(null);
  useEffect(() => {
    if (!gainKey || gainLoaded.current === gainKey) return;
    gainLoaded.current = gainKey;
    try { setMyGain(Number(sessionStorage.getItem(gainKey)) || 0); } catch { /* the total just starts at 0 */ }
  }, [gainKey]);
  useEffect(() => {
    if (!gainKey || gainLoaded.current !== gainKey || myGain <= 0) return; // (0 is never written: it must not wipe a saved total before it is read)
    try { sessionStorage.setItem(gainKey, String(myGain)); } catch { /* not remembered */ }
  }, [gainKey, myGain]);
  const boostRef = useRef(1);
  boostRef.current = boost.multiplier;
  const xpAlive = useRef(true);
  useEffect(() => { xpAlive.current = true; return () => { xpAlive.current = false; }; }, []);
  const prevShown = useRef<GameState | null>(null);
  useEffect(() => {
    const prev = prevShown.current;
    prevShown.current = state;
    if (!state || !prev || prev === state) return;
    // A timed game shows game points for every player instead of XP (XP comes at the end).
    if (isScored(state)) {
      const gained = pointEvents(prev, state).map((e) => ({ id: (xpPopId.current += 1), seat: e.seat, xp: e.points, pts: true }));
      if (gained.length === 0) return;
      setXpPops((list) => [...list, ...gained]);
      window.setTimeout(() => { if (xpAlive.current) setXpPops((list) => list.filter((p) => !gained.some((a) => a.id === p.id))); }, 1800);
      return;
    }
    const mine = new Set(xpSeatKey ? xpSeatKey.split(',').map(Number) : []);
    const events = xpEvents(prev, state).filter((e) => mine.has(e.seat));
    if (events.length === 0) return;
    if (xpMe !== null) setMyGain((g) => g + events.filter((e) => e.seat === xpMe).reduce((n, e) => n + e.xp * boostRef.current, 0));
    const added = events.map((e) => ({ id: (xpPopId.current += 1), seat: e.seat, xp: e.xp * boostRef.current }));
    setXpPops((list) => [...list, ...added]);
    // Not cleared when the state changes again, or the earlier numbers would stay on screen for good.
    window.setTimeout(() => { if (xpAlive.current) setXpPops((list) => list.filter((p) => !added.some((a) => a.id === p.id))); }, 1800);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // The admin's announcement shows once as a System line when an online game starts.
  const announced = useRef<string | null>(null);
  const announcement = useBroadcast();
  useEffect(() => { void loadBroadcast(); }, []);
  useEffect(() => {
    if (mode !== 'online' || !inPlay || !announcement || announced.current === announcement.id) return;
    announced.current = announcement.id;
    skipKey.current += 1;
    setSystemNote({ key: skipKey.current, text: announcement.text });
  }, [mode, inPlay, announcement]);

  // Daily challenges finished by this game: look before the game and again after the rewards are paid.
  const dailyBefore = useRef<Set<string> | null>(null);
  const [dailyDone, setDailyDone] = useState<{ id: string; title: string; coins: number }[]>([]);
  const dailyWasOver = useRef(false);
  const dailyTracked = !!myAccount && (mode === 'online' ? mySeat !== null : botGameSeat !== null);
  useEffect(() => {
    if (inPlay && dailyWasOver.current) { dailyBefore.current = null; dailyWasOver.current = false; } // a new game: look again
    if (!dailyTracked || !inPlay || dailyBefore.current) return;
    dailyBefore.current = new Set();
    void fetchDaily().then((d) => { dailyBefore.current = new Set((d?.items ?? []).filter((i) => i.done).map((i) => i.id)); });
  }, [dailyTracked, inPlay]);
  useEffect(() => {
    if (liveState?.phase !== 'GAME_OVER') { if (liveState && dailyDone.length) setDailyDone([]); return; }
    dailyWasOver.current = true;
    if (!dailyTracked || !dailyBefore.current) return;
    const ids = [2500, 6000].map((ms) => window.setTimeout(() => {
      void fetchDaily().then((d) => {
        const was = dailyBefore.current;
        if (!d || !was) return;
        setDailyDone(d.items.filter((i) => i.done && !was.has(i.id)).map((i) => ({ id: i.id, title: i.title, coins: i.coins })));
      });
    }, ms));
    return () => ids.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.phase, dailyTracked]);

  // A bot that wins says so (once).
  const sangWin = useRef(false);
  useEffect(() => {
    if (!liveState || liveState.phase !== 'GAME_OVER') { sangWin.current = false; return; }
    if (sangWin.current) return;
    sangWin.current = true;
    const first = liveState.placings?.[0];
    if (first === undefined || liveState.config.seats.find((x) => x.seat === first)?.kind !== 'bot') return;
    setBotSay({ key: Date.now(), seat: first, text: lineFor(first, 'win', Math.random()) });
  }, [liveState?.phase]);

  // XP: remember where the player stood before the game ends, then fetch the new total once it has been paid.
  const xpBefore = useRef<number | null>(null);
  useEffect(() => {
    if (liveState && liveState.phase !== 'GAME_OVER' && myAccount?.xp !== undefined) xpBefore.current = myAccount.xp;
  }, [liveState, myAccount?.xp]);
  useEffect(() => {
    if (liveState?.phase !== 'GAME_OVER' || (mode !== 'online' && botGameSeat === null)) return;
    const ids = [1500, 5000].map((ms) => window.setTimeout(() => { void refreshAccount(); void refreshCoins(); }, ms));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [mode, liveState?.phase, botGameSeat]);

  // A finished game against bots: tell the server the signed-in player's XP, once.
  const practiceSent = useRef(false);
  useEffect(() => {
    if (liveState?.phase !== 'GAME_OVER') { practiceSent.current = false; return; }
    if (botGameSeat === null || practiceSent.current) return;
    practiceSent.current = true;
    const won = (liveState.placings?.[0] ?? liveState.winner) === botGameSeat;
    void recordPracticeGame(won, gameXp(liveState, botGameSeat).total, liveState.captures[botGameSeat] ?? 0, liveState.stats?.lost?.[botGameSeat] ?? 0).then(() => { void refreshAccount(); void refreshCoins(); });
  }, [liveState?.phase, botGameSeat]);

  // A finished online game has nothing to continue.
  useEffect(() => {
    if (mode === 'online' && liveState?.phase === 'GAME_OVER') forgetActiveRoom();
  }, [mode, liveState?.phase]);

  // Save local games, and record finished ones in history.
  useEffect(() => {
    if (!liveState || mode !== 'local') return;
    if (liveState.phase === 'GAME_OVER') {
      if (!savedOverGameRef.current) {
        savedOverGameRef.current = true;
        const entry = {
          id: `${Date.now()}`,
          seconds: gameSeconds(liveState, Date.now() + clockOffset.current),
          finishedAt: liveState.finishedAt ?? new Date().toISOString(),
          winnerName: liveState.config.seats[liveState.winner ?? 0]?.name ?? 'Unknown',
          seatNames: liveState.config.seats.map((s) => s.name),
          captures: liveState.captures,
          turns: liveState.turnNumber,
          mode: 'local' as const,
        };
        appendHistory(entry);
        recordFinishedGame(entry); // a signed-in player's history follows the account
        clearGame();
      }
    } else {
      saveGame(liveState);
    }
  }, [liveState, mode]);

  // Move animation: walk the coin cell by cell along its route. A layout effect, so the walk starts before the
  // browser paints: otherwise the coin shows at its destination for one frame and then jumps back to the start.
  useLayoutEffect(() => {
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
    // A coin going into the centre walks every box on the way, including the one just before the centre.
    const end = moved.pathIndex;
    if (settings.animate && !prefersReducedMotion() && end > start) {
      setAnim({ coinId: moved.id, index: start, target: end, from: start });
    } else {
      setAnim(null);
    }
  }, [state, settings.animate]);

  useEffect(() => {
    if (!anim) return;
    if (anim.index === anim.target) {
      setAnim(null);
      return;
    }
    // Walk one cell towards the target (forwards for a move, backwards for a coin going home).
    const step = Math.sign(anim.target - anim.index);
    const t = setTimeout(() => {
      setAnim((a) => (a ? { ...a, index: a.index + step } : a));
    }, easedStepMs(anim.stepMs ?? STEP_MS, anim.from ?? anim.index, anim.index, anim.target));
    return () => clearTimeout(t);
  }, [anim]);

  const [beat, setBeat] = useState(0);
  // Bots (local games only). Online games are driven by the server.
  useEffect(() => {
    if (mode !== 'local' || !state || anim || kill || holding || state.paused) return;
    // The get-ready box is open: the bots wait for the 3-2-1 to end.
    if (state.readySeats && (state.startsAt === undefined || Date.now() < state.startsAt)) {
      if (state.startsAt === undefined) return;
      const wake = setTimeout(() => setBeat((b) => b + 1), state.startsAt - Date.now() + 40);
      return () => clearTimeout(wake);
    }
    if (state.phase !== 'AWAIT_THROW' && state.phase !== 'AWAIT_MOVE') return;
    const seat = state.config.seats[state.currentSeat];
    if (!seat || seat.kind !== 'bot') return;
    const t = setTimeout(() => {
      if (state.phase === 'AWAIT_THROW') {
        transport.sendMove({ type: 'THROW', source: chooseBotThrow(state) }, state.version);
      } else if (state.pending.length) {
        const move = chooseBotAction(state, state.currentSeat);
        if (move) transport.sendMove(actionForMove(move), state.version);
      }
    }, settings.botDelayMs);
    return () => clearTimeout(t);
  }, [state, anim, kill, holding, mode, transport, settings.botDelayMs, beat]);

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
    if (cornerLayout) {
      // Corner layout: the seeds rest in the gap between the board and the player boxes, in the middle.
      cx = ox + s / 2;
      cy = side === 'top' || side === 'right' ? oy - 16 : oy + s + 16;
    }
    else if (side === 'top') { cx = ox + 0.576 * s - 85; cy = oy / 2; }
    // Bottom: below and left of the bottom home, clear of the Throw button and the bottom card.
    else if (side === 'bottom') { cx = ox + 0.12 * s; cy = oy + 1.04 * s; }
    else if (side === 'right') { cx = ox + s + ox / 2; cy = oy + 0.5 * s - 60; }
    else { cx = ox / 2; cy = oy + 0.5 * s - 60; }
    const spots: [number, number][] = [[-39, -12], [-13, -12], [13, -12], [39, -12], [-26, 14], [0, 14], [26, 14]];
    return throwView.seeds.map((seed, i) => {
      const [dx, dy] = spots[i % spots.length];
      return { ...seed, trayX: (cx + dx - ox) / k, trayY: (cy + dy - oy) / k };
    });
  }, [throwView, layout?.ox, layout?.oy, layout?.s, state?.config.seats, state?.currentSeat, mode, mySeat, cornerLayout]);

  /**
   * Turn handover: when the turn passes to a human, they can throw only after a short pause, so
   * the previous player's move has clearly finished. The timer restarts on each new turn.
   */
  const [handoverReady, setHandoverReady] = useState(true);
  // A layout effect, so the next player's Throw button never flashes for one frame before the delay starts.
  useLayoutEffect(() => {
    setHandoverReady(false);
    const t = setTimeout(() => setHandoverReady(true), 1100);
    return () => clearTimeout(t);
  }, [liveState?.currentSeat, liveState?.turnNumber]);

  // Throw timer: when this player's Throw button appears, the game throws for them after 15 seconds.
  const throwRef = useRef<() => void>(() => {});
  /** The game throwing for an away player (online only). */
  const autoThrowRef = useRef<() => void>(() => {});
  // Online: how long each absent seat has been gone. For 30 seconds the name is faded and says "reconnecting";
  // after that it stays faded (the player keeps their seat and can still come back).
  const [offlineSince, setOfflineSince] = useState<Record<number, number>>({});
  const [, setNowTick] = useState(0);
  const offlineKey = (update?.offlineSeats ?? []).join(',');
  useEffect(() => {
    const now = Date.now();
    const away = update?.offlineSeats ?? [];
    setOfflineSince((prev) => {
      const next: Record<number, number> = {};
      for (const seat of away) next[seat] = prev[seat] ?? now;
      return next;
    });
    if (!away.length) return;
    const id = setInterval(() => setNowTick((n) => n + 1), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offlineKey]);
  const paused = !!state?.paused;
  const humanToThrow = !!state && (mode === 'local' ? state.config.seats[state.currentSeat]?.kind === 'human' : memberMayAct(state, mySeat, myPlayer));
  const canThrowNow = humanToThrow && !!state && state.phase === 'AWAIT_THROW' && anim === null && kill === null && !holding && !paused && handoverReady && askConfirm === null;
  // Optional move timer (Settings): when the player has not moved in time, the best move is played for them.
  const moveRef = useRef<() => void>(() => {});
  const moveSeconds = settings.moveTimer ?? 0;
  const canMoveNow = moveSeconds > 0 && humanToThrow && !!state && state.phase === 'AWAIT_MOVE' && anim === null && kill === null && !holding && !paused && handoverReady && askConfirm === null;
  useEffect(() => {
    if (!canMoveNow) return;
    const t = setTimeout(() => moveRef.current(), TIMER_GRACE_MS + moveSeconds * 1000);
    return () => clearTimeout(t);
    // Restarts for each new decision (each new state version), not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canMoveNow, state?.version, moveSeconds]);

  // The seeds were thrown but no coin has moved for a while: remind the player it is their turn to move.
  const [remind, setRemind] = useState(false);
  const waitingToMove = humanToThrow && !!state && state.phase === 'AWAIT_MOVE' && state.pending.length > 0 && anim === null && kill === null && !holding && !paused && handoverReady && askConfirm === null;
  useEffect(() => {
    setRemind(false);
    if (!waitingToMove) return;
    const t = setTimeout(() => {
      setRemind(true);
      playSound('turn');
    }, MOVE_REMINDER_MS);
    return () => clearTimeout(t);
    // Starts again for each new decision (each new state version).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingToMove, state?.version]);

  // The Hint button's suggestion: a coin to pulse and a line of text. It goes away on the next change in the game.
  const [hint, setHint] = useState<{ coinId: string | null; text: string } | null>(null);
  useEffect(() => {
    setHint(null);
  }, [liveState?.version]);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(null), 6000);
    return () => clearTimeout(t);
  }, [hint]);

  // Online only: after about 20 seconds the game throws for a player who is away. Pass and play never throws for you.
  useEffect(() => {
    if (!canThrowNow || mode !== 'online') return;
    const t = setTimeout(() => autoThrowRef.current(), TIMER_GRACE_MS + THROW_TIMEOUT_MS);
    return () => clearTimeout(t);
    // Restart the timer for each new decision (each new state version), not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canThrowNow, state?.version]);

  // A tap anywhere outside the open menu closes it.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.menu-wrap')) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [menuOpen]);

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

  /** The coin whose number choice is open (a pop-up above the coin). */
  const [choiceCoinId, setChoiceCoinId] = useState<string | null>(null);
  useEffect(() => {
    setChoiceCoinId(null);
  }, [liveState?.version]);
  useEffect(() => {
    if (!choiceCoinId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChoiceCoinId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choiceCoinId]);

  /**
   * A kill. It starts when a state shows a new capture; the word appears only once the killer's
   * coin has reached the cell. Then the killed coin walks home from that cell.
   */
  const prevSnapRef = useRef<{ captures: number[]; coins: Coin[]; kills?: number[][]; revengeReady?: boolean[][] } | null>(null);
  /** Kills by the same player in one turn, in a row: 1 is "Kill", 2 is "Double kill", and so on. */
  const streakRef = useRef<{ seat: number; turn: number; count: number } | null>(null);
  const killIdRef = useRef(0);
  // Driven by the state being SHOWN (not the newest one from the server): while the seeds are still in the air the board shows the
  // earlier state, and a kill must wait for the killer's coin to walk to the cell like everything else on the board.
  useEffect(() => {
    if (!state) return;
    const prev = prevSnapRef.current;
    prevSnapRef.current = { captures: state.captures, coins: state.coins, kills: state.kills, revengeReady: state.revengeReady };
    if (!prev) return;
    const killer = state.captures.findIndex((n, i) => n > (prev.captures[i] ?? 0));
    if (killer < 0) return;
    const victim = prev.coins.find((c) => {
      const now = state.coins.find((x) => x.id === c.id);
      return c.state === 'ON_BOARD' && now?.state === 'HOME' && c.seat !== killer;
    });
    if (!victim) return;
    const last = streakRef.current;
    const count = last && last.seat === killer && last.turn === state.turnNumber ? last.count + 1 : 1;
    streakRef.current = { seat: killer, turn: state.turnNumber, count };
    killIdRef.current += 1;
    setKill({ id: killIdRef.current, seat: killer, streak: count, revenge: isRevengeKill(prev.revengeReady ?? prev.kills, killer, victim.seat), victim, stage: 'waiting', x: 0, y: 0 });
  }, [state]);

  // The killer's coin has arrived (no coin is walking): the word pops up on the cell.
  useEffect(() => {
    if (!kill || kill.stage !== 'waiting' || anim) return;
    const rect = boardRef.current?.getBoundingClientRect();
    const at = rotatePoint(coinPoint(seats, kill.victim, kill.victim.pathIndex, 0), viewDegRef.current / 90);
    const x = rect ? rect.left + (at.x / VIEW) * rect.width : window.innerWidth / 2;
    const y = rect ? rect.top + (at.y / VIEW) * rect.height : window.innerHeight / 2;
    setKill((k) => (k && k.id === kill.id ? { ...k, stage: 'pop', x, y } : k));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kill, anim]);

  /** The word has reached the killed player's card: the killed coin now walks home. */
  const finishKill = (k: KillEvent) => {
    setKill((cur) => (cur && cur.id === k.id ? { ...cur, stage: 'walk' } : cur));
    setAnim({ coinId: k.victim.id, index: k.victim.pathIndex, target: -1, from: k.victim.pathIndex, stepMs: WALK_HOME_STEP_MS });
  };
  // Once the killed coin is at home, the kill is over.
  useEffect(() => {
    if (kill?.stage === 'walk' && !anim) setKill(null);
  }, [kill, anim]);

  /**
   * Centre celebration: a coin that has just reached the centre celebrates on its owner's card.
   * It waits until the coin's walk has ended, so the celebration starts when the coin arrives.
   */
  const [centreQueue, setCentreQueue] = useState<{ key: number; seat: number; count: number }[]>([]);
  const [celebrations, setCelebrations] = useState<{ key: number; seat: number; count: number }[]>([]);
  // The result card waits for the last coin to stop moving (and any kill or centre celebration), then a short beat.
  const [overReady, setOverReady] = useState(false);
  const isOver = state?.phase === 'GAME_OVER';
  useEffect(() => {
    if (!isOver) { setOverReady(false); return; }
    if (anim || kill || celebrations.length > 0) { setOverReady(false); return; }
    const id = window.setTimeout(() => setOverReady(true), 700);
    return () => window.clearTimeout(id);
  }, [isOver, anim, kill, celebrations.length]);

  const finishedIdsRef = useRef<Set<string> | null>(null);
  const celebrateKeyRef = useRef(0);
  useEffect(() => {
    if (!state) return;
    const finished = new Set(state.coins.filter((c) => c.state === 'FINISHED').map((c) => c.id));
    const before = finishedIdsRef.current;
    finishedIdsRef.current = finished;
    if (!before) return;
    const arrived = state.coins.filter((c) => finished.has(c.id) && !before.has(c.id));
    if (arrived.length === 0) return;
    const entries = arrived.map((c) => {
      celebrateKeyRef.current += 1;
      return { key: celebrateKeyRef.current, seat: c.seat, count: finishedBySeat(state, c.seat) };
    });
    setCentreQueue((q) => [...q, ...entries]);
  }, [state]);
  useEffect(() => {
    if (anim || centreQueue.length === 0) return;
    setCelebrations((list) => [...list, ...centreQueue]);
    setCentreQueue([]);
  }, [anim, centreQueue]);

  // Reactions: emoji and numbers stay on a name for a few seconds; attacks fly to a name, then burst.
  const [badges, setBadges] = useState<ReactionEvent[]>([]);
  /** Voice reactions whose sound is still waiting its turn (their picture stays still until it starts). */
  const [stillIds, setStillIds] = useState<Set<number>>(() => new Set());
  const [flights, setFlights] = useState<{ id: number; from: number; to: number; kind: AttackKind }[]>([]);
  /** An attack waiting for its target: the seat that sends it and what it is. Esc cancels. */
  const [armed, setArmed] = useState<{ from: number; kind: AttackKind } | null>(null);
  useEffect(() => {
    if (!transport.subscribeToReactions) return;
    return transport.subscribeToReactions((event) => {
      const r = event.reaction;
      // A phrase or clip this device has not heard of (the admin added it a moment ago): fetch the list again.
      if ((r.kind === 'phrase' || r.kind === 'voice') && !getCatalog().some((i) => i.id === (r.kind === 'phrase' ? r.id : r.clip))) void loadCatalog(true);
      if (r.kind === 'voice') {
        // The voice is heard from the side of the player who sent it (left or right of the middle).
        const side = liveStateRef.current?.config.seats.find((x) => x.seat === event.seat)?.side;
        // The picture waits, still and grey, until its sound starts; then both play together and leave together.
        let started = false;
        const begin = () => {
          if (started) return;
          started = true;
          setStillIds((w) => { if (!w.has(event.id)) return w; const n = new Set(w); n.delete(event.id); return n; });
          setTimeout(() => setBadges((list) => list.filter((b) => b.id !== event.id)), voiceShowMs(getCatalog().find((i) => i.kind === 'voice' && i.id === r.clip)));
        };
        playClip(r.clip, side === 'left' ? -0.7 : side === 'right' ? 0.7 : 0, undefined, 'queue', begin);
        if (!started) setStillIds((w) => new Set(w).add(event.id));
        setBadges((list) => [...list, event]);
        return;
      }
      if (r.kind === 'attack') {
        setFlights((list) => [...list, { id: event.id, from: event.seat, to: r.target, kind: r.attack }]);
        return;
      }
      setBadges((list) => [...list, event]);
      setTimeout(() => setBadges((list) => list.filter((b) => b.id !== event.id)), REACTION_SHOW_MS);
    });
  }, [transport]);
  // The game clock lives in its own small component (GameClock), so its once-a-second tick does not redraw the whole board.
  const clockShown = !!liveState && liveState.startedAt !== undefined;
  const clockRunning = !!liveState && liveState.phase !== 'GAME_OVER';
  // A timed game ends when its time is up (the most game points wins). Pass and play and bot games end it here; an online room
  // ends it by itself on the server, so this is only a backup, a few seconds later.
  const timeLimit = liveState ? timeLimitMs(liveState.config) : null;
  const timeUpSent = useRef(-1);
  // In the last minute of a timed game the crown goes to whoever leads on points right now, and moves when the lead changes.
  const [lastMinute, setLastMinute] = useState(false);
  useEffect(() => {
    const st = liveState;
    if (!st || !isTimed(st) || st.phase === 'GAME_OVER') { setLastMinute(false); return; }
    const limit = timeLimitMs(st.config) ?? 0;
    const tick = () => setLastMinute(limit - gameElapsedMs(st, Date.now() + clockOffset.current) <= 60_000 && !!st.startsAt === !!st.readySeats);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.version, liveState?.phase, liveState?.paused]);
  useEffect(() => {
    if (!liveState || timeLimit === null || liveState.phase === 'GAME_OVER' || spectating) return;
    const id = window.setInterval(() => {
      const left = timeLimit - gameElapsedMs(liveState, Date.now() + clockOffset.current);
      if (left > (mode === 'online' ? -4000 : 0) || timeUpSent.current === liveState.version) return;
      timeUpSent.current = liveState.version;
      transport.sendMove({ type: 'TIME_UP' }, liveState.version);
    }, 500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.version, timeLimit, liveState?.phase, liveState?.paused]);
  // Bug reports carry the clock of the moment, so a problem can be placed in the game.
  const clockTextRef = useRef<string | null>(null);
  clockTextRef.current = liveState?.startedAt !== undefined ? formatClock(gameElapsedMs(liveState, Date.now() + clockOffset.current)) : null;
  useEffect(() => {
    setClockProvider(() => clockTextRef.current ?? undefined);
    return () => setClockProvider(null);
  }, []);

  // What the game decided, kept as steps for a bug report; and the game itself, for a report sent from here.
  const lastLoggedLine = useRef<string | null>(null);
  useEffect(() => {
    if (!liveState) return;
    const fresh: string[] = [];
    for (let i = liveState.log.length - 1; i >= 0 && fresh.length < 8; i--) {
      const text = liveState.log[i].text;
      if (text === lastLoggedLine.current) break;
      fresh.unshift(text);
    }
    lastLoggedLine.current = liveState.log[liveState.log.length - 1]?.text ?? null;
    for (const line of fresh) recordStep('result', anonymiseLine(line, liveState));
    if (liveState.phase === 'AWAIT_MOVE') {
      recordStep('decision', `Seat ${liveState.currentSeat + 1} must choose a move`, `${describeSituation(liveState)}. Options: ${describeOptions(legalOptions(liveState, liveState.currentSeat))}`);
    } else if (liveState.phase === 'AWAIT_THROW') {
      recordStep('decision', `Seat ${liveState.currentSeat + 1} is to throw`, describeSituation(liveState));
    }
  }, [liveState?.version]);
  useEffect(() => {
    setReportContext({ mode });
    setSnapshotProvider(() => (liveState ? describeGame(liveState) : null));
    return () => setSnapshotProvider(null);
  }, [liveState, mode]);

  // Anonymous counts for the dashboard: a game started, a game finished.
  const countedStart = useRef(false);
  const countedOver = useRef(false);
  useEffect(() => {
    if (!liveState || spectating) return; // a viewer is not a game started or finished
    const fresh = liveState.turnNumber <= 1 && liveState.log.length <= 1;
    const info = { mode, players: liveState.config.seats.length, humans: liveState.config.seats.filter((s) => s.kind === 'human').length };
    if (fresh) {
      countedOver.current = false;
      if (!countedStart.current) {
        countedStart.current = true;
        track('game_start', info);
      }
    }
    if (liveState.phase === 'GAME_OVER' && !countedOver.current) {
      countedOver.current = true;
      countedStart.current = false;
      track('game_over', { ...info, turns: liveState.turnNumber, seconds: gameSeconds(liveState, Date.now() + clockOffset.current) });
    }
  }, [liveState?.version]);

  // A short message when someone earns a badge (not for badges already earned when the game was opened).
  const badgesSeen = useRef<number | null>(null);
  const shownBadges = state?.badges ?? [];
  useEffect(() => {
    if (!state) return;
    if (badgesSeen.current === null) {
      badgesSeen.current = shownBadges.length;
      return;
    }
    for (const b of shownBadges.slice(badgesSeen.current)) {
      const who = state.config.seats.find((x) => x.seat === b.seat)?.name ?? `Seat ${b.seat + 1}`;
      skipKey.current += 1;
      setSystemNote({ key: skipKey.current, text: `⭐ ${who}: ${t(BADGES[b.id].title)}`, star: b.seat });
    }
    badgesSeen.current = shownBadges.length;
  }, [shownBadges.length, !!state]);

  // Time spent in a game (for the player's own play time in the dashboard): runs while a game is being played.
  const playing = !!liveState && liveState.phase !== 'GAME_OVER';
  useEffect(() => (playing ? startPlayTimer() : undefined), [playing]);

  useGameSounds({
    state,
    mode,
    mySeat,
    animIndex: anim ? anim.index : null,
    // The kill sounds once the killer's coin has landed on the cell, not while it is still walking there.
    killId: kill && kill.stage !== 'waiting' ? kill.id : null,
    killKind: kill ? (kill.revenge ? 'revenge' : kill.streak >= 3 ? 'triple' : kill.streak === 2 ? 'double' : 'kill') : undefined,
    throwSound: liveThrow && liveThrowId !== null ? { id: liveThrowId, delay: liveThrow.faces && !prefersReducedMotion() ? SEEDS_LAND_S : 0 } : null,
    badgeId: badges.length ? badges[badges.length - 1].id : null,
    flightId: flights.length ? flights[flights.length - 1].id : null,
  });
  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setArmed(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [armed]);

  const sendReaction = (reaction: Reaction, fromSeat?: number) => transport.sendReaction?.(reaction, fromSeat);
  const sendAttack = (target: number) => {
    if (!armed || target === armed.from) return;
    sendReaction({ kind: 'attack', attack: armed.kind, target }, armed.from);
    setArmed(null);
  };
  /** The centre of a player's card on screen, for an attack's flight. */
  const cardCentre = (seat: number) => {
    const el = document.querySelector<HTMLElement>(`[data-seat-card="${seat}"]`);
    if (!el) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  const seats: BoardSeat[] = useMemo(
    () => (state ? state.config.seats.map((s) => ({ seat: s.seat, name: s.name, side: s.side })) : []),
    [state],
  );

  /**
   * Other players are told when someone earns a bonus or kill throw: a pop-up at that player's name for a few seconds.
   * (The thrower sees the tag beside their own throw numbers, so the pop-up is for the other players.)
   */
  const [throwPop, setThrowPop] = useState<{ key: number; seat: number; kind: 'Bonus throw' | 'Kill throw' } | null>(null);
  const throwPopKey = useRef(0);
  const popKind: 'Bonus throw' | 'Kill throw' | null = !state || state.phase === 'GAME_OVER' || state.phase !== 'AWAIT_THROW'
    ? null
    : state.rolling && state.turnThrows.length > 0
      ? (state.killThrow ? 'Kill throw' : 'Bonus throw')
      : state.killThrow
        ? 'Kill throw'
        : null;
  const popSeat = state?.currentSeat ?? -1;
  const popVersion = state?.version ?? 0;
  useEffect(() => {
    // Online only, and not for your own throw: on one device the tag beside the throw numbers is seen by everyone.
    if (!popKind || mode !== 'online' || popSeat === mySeat) return;
    throwPopKey.current += 1;
    setThrowPop({ key: throwPopKey.current, seat: popSeat, kind: popKind });
    const id = setTimeout(() => setThrowPop(null), 2600);
    return () => clearTimeout(id);
  }, [popKind, popSeat, popVersion, mode, mySeat]);

  /**
   * A number that cannot be used is shown for a moment at the player's name: the "skip" sign and the number.
   * It only watches the game log, so it never slows the game down.
   */
  const [skipPop, setSkipPop] = useState<{ key: number; seat: number; value: string } | null>(null);
  /** A note from "System" in the chat space (for example a missed kill), for the online chat to show. */
  const [systemNotes, setNotes] = useState<{ key: number; text: string }[]>([]);
  // Vidhi says it in the chat. A star event also sends a ⭐ flying from the chat to that player's name.
  const setSystemNote = (n: { key: number; text: string; star?: number }) => {
    setNotes((list) => [...list.slice(-19), { key: n.key, text: n.text }]);
    if (n.star !== undefined) flyStar(n.star);
  };
  const skipKey = useRef(0);
  /** A kill callout ("Double kill!") shown at the killer's name. */
  const calloutState = useRef<CalloutState>(START_CALLOUTS);
  /** What a bot says at its name (see botPersona). */
  const [botSay, setBotSay] = useState<{ key: number; seat: number; text: string } | null>(null);
  const seenLog = useRef<number | null>(null);
  const logLength = state?.log.length ?? 0;
  useEffect(() => {
    if (!state) return;
    const before = seenLog.current;
    seenLog.current = state.log.length;
    // Kill streaks: a game already under way is read silently, so only new kills get a callout.
    if (before === null) { calloutState.current = calloutsFor(START_CALLOUTS, state.log).state; return; }
    if (state.log.length <= before) return;
    const called = calloutsFor(calloutState.current, state.log.slice(before));
    calloutState.current = called.state;
    // "First blood" is the First kill badge, announced in the chat by Vidhi; only a rampage is added here.
    const top = called.callouts.filter((c) => c.title === 'Rampage!').pop();
    if (top) {
      const killer = state.config.seats.find((x) => x.seat === top.seat)?.name ?? '';
      skipKey.current += 1;
      setSystemNote({ key: skipKey.current, text: `${t(top.title)} ${t('{name} killed {victim}\'s coin.', { name: killer, victim: top.victim })}` });
    }
    // A bot may say something about a kill (a personality only talks: it never changes how the bot plays).
    for (const e of state.log.slice(before)) {
      const k = /^(.+) killed (.+)'s coin \d+\. It goes home\.$/.exec(e.text);
      if (!k || e.seat === null) continue;
      const seats = state.config.seats;
      const victim = seats.find((x) => x.name === k[2] && x.seat !== e.seat);
      const speaker = seats.find((x) => x.seat === e.seat)?.kind === 'bot' ? e.seat : victim?.kind === 'bot' ? victim.seat : null;
      if (speaker === null || Math.random() > 0.6) continue;
      skipKey.current += 1;
      const key = skipKey.current;
      const text = lineFor(speaker, speaker === e.seat ? 'kill' : 'killed', Math.random());
      setBotSay({ key, seat: speaker, text });
      window.setTimeout(() => setBotSay((cur) => (cur && cur.key === key ? null : cur)), 2400);
    }
    let found: { seat: number; value: string } | null = null;
    for (const e of state.log.slice(before)) {
      const missed = /^(.+) missed killing (.+)'s coin (\d+)\.$/.exec(e.text);
      if (missed) {
        skipKey.current += 1;
        setSystemNote({ key: skipKey.current, text: t('{name} missed a chance to kill {victim}\'s coin {n}.', { name: missed[1], victim: missed[2], n: missed[3] }) });
      }
      const one = /^.+'s (\d+) has no move, so it is cancelled\.$/.exec(e.text);
      const all = /^.+ has no legal move with ([\d, ]+)\.$/.exec(e.text);
      const value = one ? one[1] : all ? all[1].replace(/\s*,\s*/g, ' · ').trim() : null;
      if (value && e.seat !== null) found = { seat: e.seat, value };
    }
    if (!found) return;
    skipKey.current += 1;
    setSkipPop({ key: skipKey.current, ...found });
    const id = setTimeout(() => setSkipPop(null), 1500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logLength]);

  if (!state) {
    return (
      <main className="screen">
        <p role="status">{t('Connecting to the game…')}</p>
        {error && <p role="alert" className="error-text">{error}</p>}
        <button type="button" onClick={onHome}>{t('Back to home')}</button>
      </main>
    );
  }

  const current = state.config.seats[state.currentSeat];
  const timedGame = isScored(state);
  const timedClock = isTimed(state);
  const crownSeat = state.placings?.[0] ?? (lastMinute ? rankByPoints(state)[0] : undefined);
  // A guest sees a Sign in button by their own name (online: their seat; pass and play: the first player).
  const guestSignInSeat = getSession() || spectating ? null : mode === 'online' ? mySeat : state.config.seats.find((s) => s.kind === 'human')?.seat ?? null;
  const flyStar = (seat: number) => {
    window.setTimeout(() => {
      const from = document.querySelector<HTMLElement>('.chat-dock')?.getBoundingClientRect();
      const to = document.querySelector<HTMLElement>(`[data-seat-card="${seat}"] .home-name`)?.getBoundingClientRect()
        ?? document.querySelector<HTMLElement>(`[data-seat-card="${seat}"]`)?.getBoundingClientRect();
      if (!from || !to || typeof document.body.animate !== 'function') return;
      const star = document.createElement('div');
      star.className = 'star-fly';
      star.setAttribute('aria-hidden', 'true');
      star.textContent = '⭐';
      document.body.appendChild(star);
      const x0 = from.left + 20, y0 = from.top + from.height / 2;
      const x1 = to.left + Math.min(to.width, 60) / 2, y1 = to.top + to.height / 2;
      const a = star.animate(
        [
          { transform: `translate(${x0}px, ${y0}px) scale(0.6) rotate(0deg)`, opacity: 0 },
          { transform: `translate(${x0}px, ${y0}px) scale(1.4) rotate(90deg)`, opacity: 1, offset: 0.15 },
          { transform: `translate(${x1}px, ${y1}px) scale(1.1) rotate(360deg)`, opacity: 1, offset: 0.85 },
          { transform: `translate(${x1}px, ${y1}px) scale(2) rotate(400deg)`, opacity: 0 },
        ],
        { duration: 1300, easing: 'ease-in-out' },
      );
      a.onfinish = () => star.remove();
      window.setTimeout(() => star.remove(), 2000);
    }, 250);
  };
  const isMyTurn = mode === 'local' ? current.kind === 'human' : memberMayAct(state, mySeat, myPlayer);
  // A kill in progress counts as busy: no throw or move until the killed coin is home.
  const busy = anim !== null || kill !== null || !!state.paused;
  const canAct = isMyTurn && !busy && !holding && handoverReady && choiceCoinId === null;
  // Coins can be picked while a number chooser is open: tapping another coin moves the chooser to it.
  const canPick = isMyTurn && !busy && !holding && handoverReady && state.phase === 'AWAIT_MOVE';

  const legalMoves = state.phase === 'AWAIT_MOVE' && state.pending.length && isMyTurn
    ? legalOptions(state, state.currentSeat)
    : [];
  const legal = Object.fromEntries(legalMoves.map((m) => [m.coinId, m.destinationId]));

  // The killed coin stays on its cell until the kill word has flown to the victim's card.
  const displayIndex = (coin: Coin) => {
    if (anim && anim.coinId === coin.id) return anim.index;
    if (kill && kill.stage !== 'walk' && kill.victim.id === coin.id) return kill.victim.pathIndex;
    return coin.pathIndex;
  };

  /**
   * Home during a game asks first. Leaving a local game deletes its saved progress; a finished game
   * has nothing to lose, so it goes straight home.
   */
  const goHome = () => {
    if (gameOver) {
      onHome();
      return;
    }
    setMenuOpen(false);
    setAskConfirm('home');
  };
  const toggleSound = () => {
    const next = { ...loadSettings(), sound: !soundOn };
    saveSettings(next);
    applyFeedbackSettings(next);
    setSoundOn(next.sound);
    if (next.sound) playSound('tap');
  };
  const confirmHome = () => {
    setAskConfirm(null);
    if (mode === 'local') clearGame();
    onHome();
  };

  const send = (action: Parameters<GameTransport['sendMove']>[0]) => {
    // A double tap (or a tap and a timer) must not send the same action twice: the second would arrive with an old
    // version and be refused as "out of date", which showed as an error. Pause and resume are exempt.
    if (action.type !== 'PAUSE' && action.type !== 'RESUME') {
      const key = `${state.version}:${action.type}:${'coinId' in action ? action.coinId : ''}:${'value' in action ? action.value ?? '' : ''}`;
      const nowMs = Date.now();
      // Only a quick repeat counts as a double tap; a deliberate retry after a refusal still goes through.
      if (lastSentRef.current.key === key && nowMs - lastSentRef.current.at < 800) return;
      lastSentRef.current = { key, at: nowMs };
    }
    setError(null);
    recordStep(
      'action',
      action.type === 'THROW'
        ? 'Pressed Throw'
        : action.type === 'MOVE'
          ? `Chose to move ${Number(action.coinId.split('-c')[1] ?? 0) + 1 > 0 ? `coin ${Number(action.coinId.split('-c')[1] ?? 0) + 1}` : 'a coin'} with ${action.value ?? '?'}`
          : action.type === 'ENTER'
            ? `Chose to draw coins with ${action.value ?? '?'}`
            : action.type,
      `${describeSituation(state)}${state.phase === 'AWAIT_MOVE' ? `. Options were: ${describeOptions(legalOptions(state, state.currentSeat))}` : ''}`,
    );
    // Pause and resume do not depend on the board, so they use the newest version. The screen's own state
    // lags while the seeds are in the air, and its older version would be refused as "out of date".
    const version = action.type === 'PAUSE' || action.type === 'RESUME' ? (liveStateRef.current?.version ?? state.version) : state.version;
    transport.sendMove(action, version);
  };

  // Throw the seven seeds. The value comes from the faces (cream faces count).
  const throwNow = () => send({ type: 'THROW', source: { kind: 'seeds', faces: rollSeeds() } });

  // The throw timer is set up above, before the early return. Keep its target current.
  throwRef.current = throwNow;
  autoThrowRef.current = () => send({ type: 'THROW', source: { kind: 'seeds', faces: rollSeeds() }, auto: true });

  // Every legal move is one click: a draw, or a coin that can move.
  const playMove = (move: Move) => send(actionForMove(move));
  moveRef.current = () => {
    const best = chooseBotAction(state, state.currentSeat);
    setChoiceCoinId(null);
    if (best) playMove(best);
  };
  const showHint = () => {
    const best = chooseBotAction(state, state.currentSeat);
    if (!best) return;
    const coinNo = Number(best.coinId.split('-c')[1] ?? 0) + 1;
    const v = best.value ?? 0;
    const text = best.draws
      ? best.draws.length === 1
        ? t('Try drawing a coin with the {v}.', { v })
        : t('Try drawing {n} coins with the {v}.', { n: best.draws.length, v })
      : best.finishes
        ? t('Try bringing coin {n} to the centre with the {v}.', { n: coinNo, v })
        : best.capturedCoinId
          ? t('Try killing with coin {n}, using the {v}.', { n: coinNo, v })
          : t('Try moving coin {n} with the {v}.', { n: coinNo, v });
    setHint({ coinId: best.draws ? null : best.coinId, text });
  };

  const waiting = update?.waitingFor ?? [];
  const gameOver = state.phase === 'GAME_OVER';
  // The result card (and its confetti) appears only after the last move, kill and centre celebration have finished.
  const showOver = gameOver && overReady;
  // XP is for signed-in players in online games: everyone sees what each signed-in player earned.
  const xpSeats = new Set(xpSeatList);
  const myXpResult =
    !gameOver || xpBefore.current === null
      ? undefined
      : xpMe !== null && xpSeats.has(xpMe)
        ? { ...withBoost(gameXp(state, xpMe), boost.multiplier), before: xpBefore.current }
        : undefined;
  // The Throw button sits centred under the board, for the player whose turn it is (and only then).
  // Pass and play (two or more people sharing the device): numbers and throws are turned to face whoever they belong to.
  const passAndPlay = mode === 'local' && state.config.seats.filter((s) => s.kind === 'human').length >= 2;
  const showThrowDock = !gameOver && state.phase === 'AWAIT_THROW' && canAct && (mode === 'local' ? current.kind === 'human' : memberMayAct(state, mySeat, myPlayer));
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

  // The seeds leave the thrower's home, turned to where that home is drawn on screen.
  const throwerSide = throwView && throwView.seat !== null ? state.config.seats[throwView.seat]?.side : undefined;
  const launchSeeds = throwerSide ? launchFromHome(restingSeeds, throwerSide, Math.round(boardDeg / 90)) : restingSeeds;

  const renderCard = (seatCfg: SeatConfig) => {
    const side = displaySideOf(seatCfg.side, turns);
    const cfg = seatCfg;
    const c = countsFor(state.coins, cfg.seat);
    const isCurrent = cfg.seat === state.currentSeat && !gameOver;
    const mine = mode === 'online' ? cfg.seat === mySeat : cfg.kind === 'human';
    // A player's reactions button shows on their own card (online), or on every card (one device).
    // The React button is on your own name, whatever the turn. Online: only your own card. On one device: every human's name (bots have none).
    const reactionsHere = mode === 'online' && cfg.seat === mySeat;
    const isAttackTarget = !!armed && armed.from !== cfg.seat;
    const showSequence = isCurrent && state.turnThrows.length > 0;
    const shownMax = side === 'left' || side === 'right' ? MAX_SEQUENCE_SHOWN_SIDE : MAX_SEQUENCE_SHOWN;
    const tag = isCurrent && mine && state.phase === 'AWAIT_THROW' && state.rolling && state.turnThrows.length > 0
      ? (state.killThrow ? 'Kill throw' : 'Bonus throw')
      : isCurrent && mine && state.phase === 'AWAIT_THROW' && state.killThrow
        ? 'Kill throw'
        : null;
    const hasKillPass = state.captures[cfg.seat] > 0;
    const color = SEAT_COLORS[cfg.seat];
    // Phones: the top player's Throw goes on the right of their home, like the bottom player's. When a right-hand
    // player's card sits there (a full table), it moves to the left of the home instead, where there is room.
    const topCrowded = side === 'top' && state.config.seats.some((x) => displaySideOf(x.side, turns) === 'right');
    // Online: tap a signed-in opponent's name for their card. Guests have no account, so their name is plain text. A guest viewer has no account to add friends with.
    const profileUser = mode === 'online' && cfg.seat !== mySeat && !!getSession() ? update?.seatUsers?.[cfg.seat] : undefined;
    const seatUser = mode === 'online' && !!getSession() ? update?.seatUsers?.[cfg.seat] : undefined;
    const isMine = mode === 'online' && cfg.seat === mySeat && !!getSession() && !!myAccount;
    const isAway = mode === 'online' && !!update?.offlineSeats?.includes(cfg.seat);
    const stillAway = isAway && Date.now() - (offlineSince[cfg.seat] ?? Date.now()) < 30000;
    // Chose to leave, or has been gone for a while: the seat says so, with a way to invite someone else.
    const gone = isAway && (!!update?.leftSeats?.includes(cfg.seat) || !stillAway);
    const reconnecting = stillAway && !gone;
    const initial = (cfg.name.trim().charAt(0) || String(cfg.seat + 1)).toUpperCase();
    return (
      <Fragment key={cfg.seat}>
        {/* The player's card: Throw on top, then the initial badge and name (name on the right), then the counts */}
        <section
          className={`seat-info pos-${side}${isCurrent ? ' current' : ''}${isAttackTarget ? ' is-target' : ''}${isAway ? (reconnecting ? ' is-away is-reconnecting' : ' is-away') : ''}`}
          data-seat-card={cfg.seat}
          onClick={isAttackTarget ? () => sendAttack(cfg.seat) : undefined}
          style={{ '--seat': color } as React.CSSProperties}
          aria-label={`${cfg.name}, ${cfg.kind === 'bot' ? 'bot' : 'player'}`}
          aria-current={isCurrent ? 'true' : undefined}
        >
          <ReactionBadges items={badges.filter((b) => b.seat === cfg.seat).slice(-3)} waiting={stillIds} />
          {settings.hints !== false && isCurrent && canPick && legalMoves.length > 1 && (
            <button type="button" className="hint-bulb" onClick={(e) => { e.stopPropagation(); showHint(); }} aria-label={t('Hint')} title={t('Hint')}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <g fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
                  <path d="M9 18h6M10 22h4" />
                </g>
              </svg>
            </button>
          )}
          {botSay?.seat === cfg.seat && (
            <span key={botSay.key} className="bot-say" role="status">{t(botSay.text)}</span>
          )}
          {skipPop?.seat === cfg.seat && (
            <span key={skipPop.key} className="skip-pop" role="status" aria-label={t('{n} cannot be used', { n: skipPop.value })}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
                <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" />
                <path d="M5.6 18.4 18.4 5.6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <b>{skipPop.value}</b>
            </span>
          )}
          {throwPop?.seat === cfg.seat && (
            <span key={throwPop.key} className={`throw-kind-pop${throwPop.kind === 'Kill throw' ? ' is-kill' : ''}`} role="status">
              {t(throwPop.kind)}!
            </span>
          )}
          <div className="seat-namerow">
            {xpPops.filter((p) => p.seat === cfg.seat).map((p) => <span key={p.id} className="xp-pop" role="status">+{p.xp}{p.pts ? '' : ' XP'}</span>)}
            {timedGame ? (
              <span className="xp-mine pts-chip" title={t('Game points and time used')}>
                <b key={pointsOf(state, cfg.seat)}>{pointsOf(state, cfg.seat)}</b>
                {timedClock && <SeatClock state={state} seat={cfg.seat} offset={clockOffset} />}
              </span>
            ) : xpMe !== null && cfg.seat === xpMe && xpSeats.has(cfg.seat) && (
              <span className="xp-mine" title={t('XP earned in this game')}>{myGain} XP</span>
            )}
            <header className="home-card-head">
              <span className="home-name">
                {seatUser || isMine ? (
                  <SeatPicture username={seatUser} name={cfg.name} mine={isMine && myAccount ? { avatar: myAccount.avatar, xp: myAccount.xp ?? 0 } : null} />
                ) : <span className="seat-initial" aria-hidden="true">{initial}</span>}
                {profileUser ? (
                  <button type="button" className="name-link" onClick={(e) => { e.stopPropagation(); setCardOf({ username: profileUser, rect: e.currentTarget.getBoundingClientRect() }); }} aria-label={t('Show profile of {who}', { who: cfg.name })}>{cfg.name}</button>
                ) : cfg.name}
                {crownSeat === cfg.seat && <NameCrown />}
                {guestSignInSeat === cfg.seat && onSignIn && <button type="button" className="seat-signin" onClick={(e) => { e.stopPropagation(); onSignIn(); }}>{t('Sign in')}</button>}
                <small>{cfg.kind === 'bot' ? ` · ${t('bot')}` : mode === 'online' && cfg.seat === mySeat ? ` · ${t('you')}` : ''}</small>
                {siteTheme === 'doomsday' && <small className="hero-tag" title={heroOf(cfg.seat).power}> · {heroOf(cfg.seat).mark} {heroOf(cfg.seat).name}</small>}
                {reconnecting && <small className="off-tag"> · {t('reconnecting')}…</small>}
                {!isAway && mode === 'online' && state.autoSeats?.includes(cfg.seat) && <span className="auto-badge" role="img" aria-label={t('auto')} title={t('Playing automatically until you play yourself')}>A</span>}
              </span>
            </header>
          </div>
          {cfg.members && cfg.members.length > 0 && (
            <ul className="team-roster" aria-label={`${cfg.name} members`}>
              {cfg.members.map((m, i) => (
                <li key={i} className={isCurrent && i === activeMemberIndex(cfg, state.teamTurns, cfg.seat) ? 'is-active-member' : undefined}>{m}</li>
              ))}
            </ul>
          )}
          {gone && (
            <div className="seat-left" role="status">
              <span>{t('{name} left the game', { name: cfg.name })}</span>
              {inviteLink && (
                <button
                  type="button"
                  className="seat-invite"
                  onClick={(e) => {
                    e.stopPropagation();
                    void shareRoom(inviteLink, inviteLink.split('room=')[1]?.slice(0, 6) ?? '').then((r) => {
                      if (r === 'copied') notify(t('Invite link copied. Send it to a friend.'), 'ok');
                      else if (r === 'failed') notify(t('Could not share the link. Copy it from the address bar.'), 'error');
                    });
                  }}
                >
                  {t('Invite others')}
                </button>
              )}
            </div>
          )}
          <p className="home-stats">
            <span><StatIcon kind="home" n={c.home} /><StatIcon kind="track" n={c.board} /></span>
            <span><StatIcon kind="centre" n={c.finished} /><StatIcon kind="kill" n={state.captures[cfg.seat] ?? 0} /><StatIcon kind="death" n={state.stats?.lost?.[cfg.seat] ?? 0} /></span>
          </p>
          {isCurrent && canMoveNow && (
            <span key={state.version} className="move-timer" style={{ animation: `timer-show 1ms linear ${TIMER_GRACE_MS}ms forwards, move-countdown ${moveSeconds}s linear ${TIMER_GRACE_MS}ms forwards` }} aria-hidden="true" />
          )}
          {reactionsHere && (
            <ReactionTray
              armed={armed?.from === cfg.seat ? armed.kind : null}
              onSend={(r) => sendReaction(r, cfg.seat)}
              direct={state.config.seats.length === 2}
              onArm={(kind) => {
                // Two players: the attack goes straight to the opponent. More: pick who to aim at.
                const others = state.config.seats.filter((s) => s.seat !== cfg.seat);
                if (others.length === 1) sendReaction({ kind: 'attack', attack: kind, target: others[0].seat }, cfg.seat);
                else setArmed({ from: cfg.seat, kind });
              }}
            />
          )}
        </section>

        {/* The throw numbers, beside the home semicircle; the bonus or kill tag sits under them */}
        {(showSequence || tag) && (
          <div className={`seat-seq pos-${side}${topCrowded ? ' is-crowded' : ''}`} style={{ '--seat': color, '--n': Math.min(state.turnThrows.length, shownMax) + (state.turnThrows.length > shownMax ? 1 : 0) || 1 } as React.CSSProperties}>
            {showSequence && (
              <div className="sequence" aria-label={t('Throws: {list}', { list: state.turnThrows.join(', ') })}>
                {/* A very long run shows only the latest numbers, with how many came before */}
                {state.turnThrows.length > shownMax && (
                  <span className="seq-more">+{state.turnThrows.length - shownMax}</span>
                )}
                {state.turnThrows.slice(-shownMax).map((v, j) => {
                  const i = j + Math.max(0, state.turnThrows.length - shownMax);
                  const usage = usedThrows(state.turnThrows, state.pending);
                  const used = usage[i];
                  // The active number is the first one still waiting (numbers can be used in any order).
                  const active = state.phase === 'AWAIT_MOVE' && !used && usage.indexOf(false) === i;
                  const power = throwKind(v) === 'power';
                  const base = `seq${power ? ' power' : ''}`;
                  return (
                    <span key={i}>
                      <span className={used ? `${base} used` : active ? `${base} active` : base}>{v}</span>
                      {i < state.turnThrows.length - 1 && <span className={used ? 'seq-sep used' : 'seq-sep'}>, </span>}
                    </span>
                  );
                })}
              </div>
            )}
            {tag && <span className={`bonus-tag${tag === 'Kill throw' ? ' is-kill' : ''}`}>{t(tag)}</span>}
          </div>
        )}

        {/* Pass and play: Throw sits beside the home of the player whose turn it is, turned to face them
            (the device lies between the players, so each sees it the right way up) */}
        {mode === 'local' && showThrowDock && isCurrent && (
          <button type="button" className={`throw-button local-throw pos-${side}${topCrowded ? ' is-crowded' : ''}`} onClick={throwNow}>
            <span key={state.version} className="throw-timer" aria-hidden="true" />
            {t('Throw')}
          </button>
        )}

        {/* Online: the Throw button sits beside this player's home semicircle, only on their turn to throw */}
        {mode === 'online' && showThrowDock && isCurrent && (
          <button type="button" className={`throw-button home-throw pos-${side}`} onClick={throwNow}>
            <span key={state.version} className="throw-timer" aria-hidden="true" />
            {t('Throw')}
          </button>
        )}

        {/* Red dot on the home semicircle: some of this player's coins have never come out of home yet. It goes
            away once every coin has been drawn at least once (a killed coin that goes home again still counts). */}
        {/* Red dot beside the home semicircle (outside the board): some of this player's coins have never come out of
            home yet. It goes away once every coin has been drawn at least once; a killed coin does not bring it back. */}
        {coinsYetToDraw(state, cfg.seat) > 0 && (
          <span
            className={`draw-dot pos-${side}`}
            role="img"
            title={t('{n} coins have not come out of home yet', { n: coinsYetToDraw(state, cfg.seat) })}
            aria-label={t('{n} coins have not come out of home yet', { n: coinsYetToDraw(state, cfg.seat) })}
          />
        )}

        {/* Gold star on the home semicircle: this player has a kill pass (a capture), so the pivot is open */}
        {hasKillPass && (
          <span className={`kill-dot pos-${side}`} title={t('Kill pass')} aria-label={t('{name} has the kill pass', { name: cfg.name })} />
        )}
      </Fragment>
    );
  };

  return (
    <main ref={screenRef} className={`game-screen is-${mode}${state?.config.teamMode ? ' has-teams' : ''}${leaving ? ' is-leaving' : ''}${remind ? ' is-reminding' : ''}${mode === 'online' ? ' has-chat' : ''}`}>
      {/* In fullscreen only this screen is drawn, so the site theme's moving layer must live inside it too (CSS shows it only then) */}
      <DoomsdayFx />
      <div className="stage" ref={stageRef}>
      <section ref={boardRef} className="board-wrap" aria-label={t('Board')} style={{ viewTransitionName: 'game-board' } as React.CSSProperties}>
          <Board
            degrees={boardDeg}
            faceOwner={passAndPlay}
            seats={seats}
            coins={state.coins}
            displayIndex={displayIndex}
            spotlightSeat={gameOver ? null : state.currentSeat}
            pathSeats={showPaths ? state.config.seats.map((s) => s.seat) : undefined}
            legal={isMyTurn && !busy && !holding ? legal : {}}
            selectedCoinId={choiceCoinId}
            hintCoinId={hint?.coinId ?? null}
            onCoinClick={
              canPick
                ? (id) => {
                    // Tapping the coin whose chooser is open closes it.
                    if (id === choiceCoinId) {
                      setChoiceCoinId(null);
                      return;
                    }
                    // One legal number for this coin: it is played at once. Several: the chooser opens,
                    // listing only the legal numbers. Tapping another coin while a chooser is open moves it.
                    const opts = legalMoves.filter((m) => m.coinId === id);
                    if (opts.length === 1) {
                      setChoiceCoinId(null);
                      playMove(opts[0]);
                    } else if (opts.length > 1) setChoiceCoinId(id);
                  }
                : undefined
            }
          />
          {choiceCoinId && canPick && (() => {
            const coin = state.coins.find((c) => c.id === choiceCoinId);
            const opts = legalMoves.filter((m) => m.coinId === choiceCoinId);
            if (!coin || opts.length === 0) return null;
            const at = rotatePoint(coinPoint(seats, coin, coin.pathIndex, 0), boardDeg / 90);
            return (
              <div
                className={`number-choice${mode === 'local' ? ` pos-${displaySideOf(state.config.seats[state.currentSeat]?.side ?? 'bottom', turns)}` : ''}`}
                role="group"
                aria-label={t('Choose a number to move this coin')}
                style={{ left: `${(at.x / VIEW) * 100}%`, top: `${(at.y / VIEW) * 100}%` }}
              >
                {opts.map((m) => {
                  const power = throwKind(m.value ?? 0) === 'power';
                  const coinNum = Number(m.coinId.split('-c')[1] ?? 0) + 1;
                  const label = m.draws
                    ? t('Draw {n} coins', { n: m.draws.length })
                    : m.finishes ? t('Reaches the centre') : t('Coin {n} moves {v} steps', { n: coinNum, v: m.value ?? 0 });
                  return (
                    <button
                      key={`${m.value}-${m.destinationId}-${m.draws ? 'd' : 'm'}`}
                      type="button"
                      className={`choice-num${power ? ' power' : ''}`}
                      title={label}
                      aria-label={`${m.value}: ${label}`}
                      onClick={() => {
                        setChoiceCoinId(null);
                        playMove(m);
                      }}
                    >
                      {m.value}
                    </button>
                  );
                })}
              </div>
            );
          })()}
      </section>
          {state.config.seats.map((seatCfg) => renderCard(seatCfg))}
          {flights.map((f) => (
            <AttackFx
              key={f.id}
              kind={f.kind}
              from={cardCentre(f.from)}
              to={cardCentre(f.to)}
              onDone={() => {
                // The attack bursts on the name and is gone: nothing stays behind.
                setFlights((list) => list.filter((x) => x.id !== f.id));
              }}
            />
          ))}
          {hint && (
            <div className="hint-toast" role="status">
              💡 {hint.text}
            </div>
          )}
          {!hint && remind && choiceCoinId === null && (
            <div className="hint-toast move-reminder" role="status">
              {mode === 'local' ? t('{name}, it is your turn: tap a coin to move.', { name: current.name }) : t('Your turn: tap a coin to move.')}
            </div>
          )}
          {armed && (
            <div className="armed-hint" role="status">
              {t("Tap a player's name to send the {icon} (Esc cancels)", { icon: attackIcon(armed.kind) })}
            </div>
          )}
          {throwView && throwView.seat !== null && (() => {
            const thrower = state.config.seats[throwView.seat];
            const side = displaySideOf(thrower.side, turns);
            return (
              <div key={`pop-${throwView.id}`} className={`throw-pop pos-${side}${throwView.kind === 'power' ? ' power' : ''}`} aria-hidden="true">
                {throwView.value}
              </div>
            );
          })()}
          {throwView && layout && (
            <ThrowField
              key={`field-${throwView.id}`}
              seeds={launchSeeds}
              value={throwView.value}
              kind={throwView.kind}
              viewBox={stageViewBox}
            />
          )}
      </div>

      {/* Three-dot menu: log, developer tools, invite link, home and new game */}
      {/* Home, always at the top left (also on phones) */}
      <button type="button" className="icon-round game-home" aria-label={t('Home')} title={t('Home')} onClick={goHome}>
        <span className="icon-svg"><HomeIcon /></span>
      </button>

      {update?.bet && <PotBadge stake={update.bet.stake} pot={update.bet.pot} guestRoom={update.bet.guestRoom} />}
      {(spectating || (update?.spectators ?? 0) > 0) && (
        <div className={`spectator-bar${spectating ? ' is-you' : ''}`} role="status">
          <span aria-hidden="true">👁</span>
          {spectating
            ? <span>{t('You are watching')}{(update?.spectators ?? 0) > 1 ? ` · ${t('{n} watching', { n: update?.spectators ?? 0 })}` : ''}</span>
            : <span>{t('{n} watching', { n: update?.spectators ?? 0 })}</span>}
          {spectating && <button type="button" onClick={onHome}>{t('Leave')}</button>}
        </div>
      )}
      {clockShown && liveState && <GameClock state={liveState} offset={clockOffset} running={clockRunning} />}

      {/* Sound on or off: one tap, always in the top bar */}
      <button
        type="button"
        className="icon-round game-sound"
        aria-label={soundOn ? t('Turn sound off') : t('Turn sound on')}
        title={soundOn ? t('Turn sound off') : t('Turn sound on')}
        aria-pressed={soundOn}
        onClick={toggleSound}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
          {soundOn ? <><path d="M16 9a5 5 0 0 1 0 6" /><path d="M19.364 18.364a9 9 0 0 0 0-12.728" /></> : <path d="m22 9-6 6m0-6 6 6" />}
        </svg>
      </button>

      <button
        type="button"
        className="icon-round game-fullscreen"
        aria-label={t(isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen')}
        title={t(isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen')}
        aria-pressed={isFullscreen}
        onClick={() => void toggleFullscreen()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          {isFullscreen
            ? <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
            : <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />}
        </svg>
      </button>

      {showFullscreenTip && !isFullscreen && (
        <div className="fullscreen-tip" role="status" aria-live="polite">
          <span>{typeof screenRef.current?.requestFullscreen === 'function' ? t('For a better experience, go fullscreen.') : t('For full screen, add the game to your Home Screen.')}</span>
          <button type="button" aria-label={t('Dismiss')} onClick={() => setShowFullscreenTip(false)}>×</button>
        </div>
      )}

      <div className={`menu-wrap${menuOpen ? ' open' : ''}`}>
        <button
          type="button"
          className="menu-button"
          aria-label={t('Menu')}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="5" r="1.4" fill="currentColor" />
            <circle cx="12" cy="12" r="1.4" fill="currentColor" />
            <circle cx="12" cy="19" r="1.4" fill="currentColor" />
          </svg>
        </button>
        <aside className="drawer" aria-label={t('Game menu')}>
          <h2>{t('Menu')}</h2>
          <nav className="menu-list" aria-label={t('Game menu')}>
            <MenuItem icon="report" label={t('Report a problem')} onClick={() => { setMenuOpen(false); openFeedback('report'); }} />
            <MenuItem icon="suggest" label={t('Suggest an idea')} onClick={() => { setMenuOpen(false); openFeedback('suggestion'); }} />
            {!gameOver && <MenuItem icon="pause" label={t('Pause game')} onClick={() => { setMenuOpen(false); send({ type: 'PAUSE' }); }} />}
            <MenuItem icon="rules" label={t('Rules')} onClick={() => { setMenuOpen(false); setRulesFocus(0); }} />
            <MenuItem icon="path" label={showPaths ? t('Hide paths') : t('Show paths')} onClick={() => { setMenuOpen(false); togglePaths(); }} />
            <MenuItem icon="layout" label={t('Customize layout')} onClick={() => { setMenuOpen(false); setEditingLayout(true); }} />
            <MenuItem icon="settings" label={t('Settings')} onClick={() => { setMenuOpen(false); setShowSettings(true); }} />
            <MenuItem icon="log" label={t('Game log')} expanded={logOpen} onClick={() => setLogOpen((o) => !o)} />
          </nav>
          {logOpen && (
            <ol className="log" aria-live="polite">
              {state.log.slice(-40).map((entry, i) => (
                <li key={`${state.log.length}-${i}`}>{tLog(entry.text)}</li>
              ))}
            </ol>
          )}
          {devItems}
          {error && <p role="alert" className="error-text">{error}</p>}
          {mode === 'online' && update?.stalled && (
            <p className="muted" role="status">
              {t('Everyone else left. Invite a player with the room link to carry on.')}
              {inviteLink && <> <a href={inviteLink}>{inviteLink}</a></>}
            </p>
          )}
          {mode === 'online' && waiting.length > 0 && inviteLink && (
            <p className="muted">
              Invite link: <a href={inviteLink}>{inviteLink}</a>
            </p>
          )}
        </aside>
      </div>

      {kill && kill.stage === 'pop' && (
        <KillFx
          key={kill.id}
          word={killWord(kill.streak, kill.revenge)}
          x={kill.x}
          y={kill.y}
          targetSeat={kill.victim.seat}
          decree={siteTheme === 'doomsday' ? decreeFor(kill.seat, kill.victim.seat, kill.id) : undefined}
          hero={siteTheme === 'doomsday' ? heroOf(kill.seat).id : undefined}
          onDone={() => finishKill(kill)}
        />
      )}

      {state.paused && !gameOver && (
        <div className="pause-overlay" role="dialog" aria-modal="true" aria-label={t('Game paused')}>
          <div className="pause-card">
            <h2>{t('Game paused')}</h2>
            <p>{t('Paused by {name}', { name: state.paused.by })}</p>
            <button type="button" className="btn-primary" onClick={() => send({ type: 'RESUME' })}>{t('Resume')}</button>
          </div>
        </div>
      )}

      {celebrations.map((c) => (
        <Fragment key={c.key}>
          <CentreCelebration
            seat={c.seat}
            name={seats.find((s) => s.seat === c.seat)?.name ?? 'Player'}
            color={SEAT_COLORS[c.seat]}
            place="board"
            count={c.count}
            onDone={() => setCelebrations((list) => list.filter((x) => x.key !== c.key))}
          />
        </Fragment>
      ))}

      <LiveFeed log={state.log} seats={state.config.seats} onRule={(n) => setRulesFocus(n)} />
      {rulesFocus !== null && rulesFocus > 0 && !rulesAll && <RulePopup n={rulesFocus} onClose={() => setRulesFocus(null)} onAll={() => setRulesAll(true)} />}
      {rulesFocus !== null && (rulesFocus === 0 || rulesAll) && <RulesSheet focus={rulesFocus || null} onClose={() => { setRulesAll(false); setRulesFocus(null); }} />}

      {state.readySeats && (
        <StartBriefing
          state={state}
          mode={mode === 'online' ? 'online' : 'local'}
          mySeat={mySeat}
          spectating={spectating}
          offset={clockOffset}
          guest={!getSession() && !spectating}
          onSignIn={onSignIn}
          onReady={(seat) => transport.sendMove({ type: 'READY', seat }, liveStateRef.current?.version ?? state.version)}
        />
      )}
      {mode === 'online' ? <OnlineChat transport={transport} systemNotes={systemNotes} spectator={spectating} /> : <OnlineChat transport={transport} systemNotes={systemNotes} systemOnly />}
      {editingLayout ? <LayoutEditor onDone={() => { setEditingLayout(false); setLayoutVersion((v) => v + 1); }} /> : <LayoutStyle key={layoutVersion} />}

      {cardOf && <PlayerCard username={cardOf.username} anchor={cardOf.rect} roomId={inviteLink?.split('room=')[1]?.slice(0, 6) ?? ''} onClose={() => setCardOf(null)} />}

      {askConfirm === 'home' && (
        <ConfirmDialog
          title={t('Leave this game?')}
          message={mode === 'local' ? t('Your current game progress will be lost.') : t('You will leave this game.')}
          confirmLabel={t('Go to home')}
          danger={mode === 'local'}
          onConfirm={confirmHome}
          onCancel={() => setAskConfirm(null)}
        />
      )}
      {askConfirm === 'new' && (
        <ConfirmDialog
          title={t('Start a new game?')}
          message={t('The current game will be deleted.')}
          confirmLabel={t('New game')}
          danger
          onConfirm={() => {
            setAskConfirm(null);
            onNewGame();
          }}
          onCancel={() => setAskConfirm(null)}
        />
      )}

      {showOver && (
        <GameOverScreen
          placings={(state.placings ?? []).map((seat) => {
            const cfg = state.config.seats.find((x) => x.seat === seat);
            return {
              seat,
              name: cfg?.name ?? `Seat ${seat + 1}`,
              color: SEAT_COLORS[seat],
              centre: countsFor(state.coins, seat).finished,
              kills: state.captures[seat] ?? 0,
              deaths: state.stats?.lost?.[seat] ?? 0,
              coins: update?.bet?.payouts?.[seat],
              badges: badgesOfSeat(state, seat),
              xp: xpSeats.has(seat) ? withBoost(gameXp(state, seat), boost.multiplier).total : undefined,
              points: timedGame ? pointsOf(state, seat) : undefined,
            };
          })}
          awards={gameAwards(state)}
          quips={quipsFor(state)}
          myXp={myXpResult}
          dailyDone={dailyDone}
          modeLabel={modeBlurb(state.config).title}
          guestHint={!myAccount && (mode === 'online' ? mySeat !== null : humanSeats.length === 1 && state.config.seats.length > 1)}
          onSignIn={onSignIn}
          onRematch={
            spectating
              ? undefined
              : mode === 'online'
              ? update?.bet
                ? undefined // a bet game is played once: another game is a new room with a new bet
                : transport.sendRematch
                ? () => transport.sendRematch?.()
                : undefined
              : onRematch
                ? () => onRematch(state.config)
                : undefined
          }
          rematch={
            mode === 'online' && update?.rematch
              ? {
                  voted: mySeat !== null && update.rematch.seats.includes(mySeat),
                  votes: update.rematch.seats.length,
                  needed: update.rematch.needed,
                }
              : undefined
          }
          onNewGame={onNewGame}
          onHome={onHome}
        />
      )}
      {showSettings && <GameSettingsSheet onClose={() => setShowSettings(false)} onChanged={(next) => setSoundOn(next.sound !== false)} />}
      {/* Keep the last log line available for screen readers without a visible notice. */}
      <span className="sr-only" aria-live="polite">{lastLog ? tLog(lastLog.text) : ''}</span>
    </main>
  );
}

/** A player's used time in a timed game. It counts up only while it is that player's turn. */
function SeatClock({ state, seat, offset }: { state: GameState; seat: number; offset: { current: number } }) {
  const [now, setNow] = useState(() => Date.now());
  const running = seat === state.currentSeat && !state.paused && state.phase !== 'GAME_OVER';
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  return <span className={`seat-time${running ? ' is-running' : ''}`} title={t('Time used')}>{formatClock(seatTimeMs(state, seat, now + offset.current))}</span>;
}

/** The game time at the top. It ticks once a second by itself, so only this small piece is redrawn. */
function GameClock({ state, offset, running }: { state: GameState; offset: { current: number }; running: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  const limit = timeLimitMs(state.config);
  if (limit !== null) {
    // A timed game counts down. The last minute turns red.
    const left = Math.max(0, limit - gameElapsedMs(state, now + offset.current));
    return (
      <div className={`game-clock is-countdown${left <= 60_000 ? ' is-low' : ''}`} role="timer" aria-label={t('Time left')}>
        ⏳ {formatClock(left)} <small>{t('left')}</small>
      </div>
    );
  }
  return (
    <div className="game-clock" role="timer" aria-label="Game time">
      {formatClock(gameElapsedMs(state, now + offset.current))}
    </div>
  );
}

/**
 * The live feed: what is happening in the game, one line at a time, like a live chat.
 * New lines come in at the bottom and the whole feed slides up, so older lines keep moving up.
 */
function LiveFeed({ log, seats, onRule }: { log: LogEntry[]; seats: SeatConfig[]; onRule: (n: number) => void }) {
  const visible = log.slice(-14);
  const start = log.length - visible.length;
  return (
    <div className="live-feed" aria-live="polite" aria-label={t('Live game updates')}>
      <ul key={log.length} className="live-feed-list">
        {visible.map((e, i) => {
          const color = e.seat !== null && seats[e.seat] ? SEAT_COLORS[e.seat] : undefined;
          return (
            <li key={start + i} style={{ color }}>
              <span className="feed-text">{(() => { const line = commentate(e.text, start + i, tCommentary); return line === e.text ? tLog(e.text) : line; })()}</span>
              {e.rule !== undefined && (
                <button type="button" className="rule-chip" onClick={() => onRule(e.rule!)} aria-label={t('Rule {n}', { n: e.rule })}>
                  {t('Rule {n}', { n: e.rule })}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
