import { useEffect, useRef, useState } from 'react';
import { NEEDS_GAME, pathFor, routeName, type RouteName } from './routes';
import { GameScreen } from './ui/screens/GameScreen';
import { SetupScreen } from './ui/screens/SetupScreen';
import { guestName } from './account/guest';
import { OnlineEntry, OnlineLobby, PENDING_ROOM } from './ui/screens/OnlineScreen';
import { LocalTeamSetup } from './ui/screens/TeamBoard';
import type { TeamLayout } from './game/teamLayout';
import { BoardPreviewScreen, HistoryScreen, HomeScreen, RulesScreen, SettingsPopup, SettingsScreen } from './ui/screens/InfoScreens';
import { HowToPlayGuide } from './ui/screens/HowToPlayGuide';
import { PracticeScreen } from './ui/screens/PracticeScreen';
import { TeamUpChoice } from './ui/screens/TeamUpChoice';
import { AboutScreen } from './ui/screens/AboutScreen';
import { createGame } from './game/gameEngine';
import type { GameConfig } from './game/types';
import { notify } from './ui/toastBus';
import { WATCH_EVENT, answerInvite, sendPresence, useInvites } from './account/friends';
import { forgetActiveRoom, recallActiveRoom, rememberActiveRoom } from './net/activeRoom';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { LocalGameTransport, recallRoomToken, WebSocketTransport, type GameTransport, type RoomUpdate } from './net/transport';
import { usePresenceCounts } from './net/presence';
import { useVisitTotals } from './net/visits';
import { clearGame, loadGame, loadSettings, rememberNames, saveSettings, type Settings } from './persist/store';
import type { SetupRequest } from './game/playerConfig';
import type { OnlineSetup } from './net/protocol';
import { DevItems } from './ui/DevMenu';
import { applyFeedbackSettings, bindAudioUnlock } from './ui/sound';
import { applyAccessibility } from './ui/accessibility';
import { setLanguage, t, useLanguage } from './i18n';
import { API_BASE } from './net/apiBase';
import { FeedbackHost } from './ui/FeedbackDialog';
import { ToastHost } from './ui/ToastHost';
import { onGoTo } from './ui/appNav';
import { AdminDashboard } from './admin/AdminScreens';
import { ReactionsPage } from './admin/ReactionsAdmin';
import { ProfileScreen, SignInScreen, WelcomeGate } from './account/AccountScreens';
import { chosenDisplayName, claimLoginStreak, chosenGuest, finishGoogle, readGoogleReturn, syncLocalHistory, useAccount } from './account/account';
import { useAdminSession, useSession } from './admin/session';
import { loadSiteTheme } from './theme/siteThemeStore';
import { refreshCoins } from './account/coins';
import { refreshFriends } from './account/friends';
import { DoomsdayFx } from './theme/DoomsdayFx';
import { getAdminSession, getSession } from './admin/session';
import { setAnalyticsEnabled, startSession, track } from './diagnostics/analytics';
import { recordStep } from './diagnostics/stepLog';
import { setReportContext } from './diagnostics/report';
import { ScreenBar } from './ui/ScreenBar';
import { GAME_EXIT_MS, navKind, withViewTransition } from './ui/viewTransition';
import { tError } from './i18n/logText';
import { Ico } from './ui/Ico';

/** Where the room server runs. Dev defaults to the local Worker; production can set VITE_API_URL. */
const WS_BASE: string = API_BASE
  ? API_BASE.replace(/^http/, 'ws')
  : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;

/** Online play is two human players, no bots. */

type Screen =
  | { name: 'home' }
  | { name: 'setup' }
  | { name: 'teamup' }
  | { name: 'teamchoice' }
  | { name: 'teamonline' }
  | { name: 'online' }
  | { name: 'lobby'; transport: GameTransport; roomId: string; seat: number | null; link: string }
  | { name: 'preview' }
  | { name: 'history' }
  | { name: 'rules' }
  | { name: 'about' }
  | { name: 'guide' }
  | { name: 'practice' }
  | { name: 'login' }
  | { name: 'admin' }
  | { name: 'reactions' }
  | { name: 'profile' }
  | { name: 'settings' }
  | { name: 'game'; transport: GameTransport; mode: 'local' | 'online'; mySeat: number | null; myPlayer?: number | null; inviteLink: string | null; presencePlayers?: number; /** Online: this device only watches. */ spectating?: boolean };

/** The plain screens (no game or room behind them) for an address, used on load and for Back and Forward. */
function plainScreen(name: RouteName | null): Screen | null {
  if (!name || NEEDS_GAME.includes(name)) return null;
  return { name } as Screen;
}

/** The room code in a screen's own data (a lobby, or an online game's invite link), for the address bar. */
function roomOf(screen: Screen): string | null {
  if (screen.name === 'lobby') return screen.roomId;
  if (screen.name === 'game' && screen.mode === 'online' && screen.inviteLink) return new URL(screen.inviteLink).searchParams.get('room');
  return null;
}

/** Puts a screen's address in the browser bar (a new history step, so Back works). */
function pushRoute(screen: Screen): void {
  const target = pathFor(screen.name, roomOf(screen));
  if (`${window.location.pathname}${window.location.search}` !== target) window.history.pushState(null, '', target);
}

function roomFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('room');
}

/** The passcode in a private room's link. */
function passFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('pass');
}

/** The link another player opens to join this room (a private room's link carries its passcode too). */
function inviteLink(roomId: string, passcode?: string): string {
  return `${window.location.origin}/?room=${roomId}${passcode ? `&pass=${passcode}` : ''}`;
}

export default function App() {
  useLanguage(); // draw everything again when the language changes
  const [settingsPopup, setSettingsPopup] = useState<{ x: number } | null>(null);
  const [screen, setScreen] = useState<Screen>(() => (roomFromUrl() ? { name: 'online' } : (plainScreen(routeName(window.location.pathname)) ?? { name: 'home' })));
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const [settings, setSettings] = useState<Settings>(() => {
    const saved = loadSettings();
    setLanguage(saved.language ?? 'en'); // the first screen is already in the chosen language
    return saved;
  });
  useEffect(() => {
    applyFeedbackSettings(settings);
    applyAccessibility(settings);
    setLanguage(settings.language ?? 'en');
    setAnalyticsEnabled(settings.analytics !== false);
    bindAudioUnlock();
    startSession({ lang: settings.language ?? 'en', palette: settings.palette ?? 'violet' });
  }, [settings]);
  // Settings saved on the Settings screen (or its pop-up).
  useEffect(() => {
    const on = () => setSettings(loadSettings());
    window.addEventListener('ashta-settings-saved', on);
    return () => window.removeEventListener('ashta-settings-saved', on);
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Live player counts from the room server (null when it cannot be reached). */
  const live = usePresenceCounts(API_BASE);
  const visitTotals = useVisitTotals();
  /** Developer tool: throws during render, to check the error screen. */
  const [devCrash, setDevCrash] = useState(false);
  const [gameLeaving, setGameLeaving] = useState(false);
  /** Every screen change animates: the old screen fades and slides out, the new one comes in. */
  const navigate = (next: Screen) =>
    withViewTransition(() => {
      setScreen(next);
      pushRoute(next);
    }, navKind(screenRef.current.name, next.name));

  // Who is signed in. A guest has no session. The first time someone arrives (and on a shared link),
  // they are asked once: sign in with Google, or carry on as a guest. Only when Google sign-in is set up.
  const session = useSession();
  /** Developer tools and test throws are for the admin account only. */
  const isAdmin = !!useAdminSession();
  const testMode = isAdmin && settings.defaultTestMode;
  // The play coins: read again when someone signs in or out.
  const signedInAs = session?.user ?? null;
  useEffect(() => {
    void refreshCoins();
    void refreshFriends();
  }, [signedInAs]);
  // The site theme the admin chose: checked at start, when the admin signs in or out, when the tab comes back, and every minute.
  useEffect(() => {
    void loadSiteTheme();
    const id = setInterval(() => void loadSiteTheme(), 60_000);
    const onShow = () => document.visibilityState === 'visible' && void loadSiteTheme();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [isAdmin]);
  const account = useAccount();
  const accountRef = useRef(account);
  accountRef.current = account;
  const [gate, setGate] = useState(false);
  const [signInNote, setSignInNote] = useState<string | null>(null);
  // Asked once, when the game opens. Logging out later does not bring the question back.
  useEffect(() => {
    if (session || chosenGuest() || import.meta.env.MODE === 'test') return;
    setGate(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (session) setGate(false);
  }, [session]);

  // Coming back from Google: finish the sign-in (or the linking), then show the profile or home.
  useEffect(() => {
    const ret = readGoogleReturn();
    if (!ret) return;
    void finishGoogle(ret).then((r) => {
      if (!r.ok) setSignInNote(r.error);
      else navigate({ name: r.mode === 'link' || r.isNew ? 'profile' : 'home' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Right after signing in, the games already on this device join the account's history.
  useEffect(() => {
    if (account) void syncLocalHistory(account.id);
  }, [account?.id]);

  // A menu anywhere can ask for the login, the analytics or the profile.
  useEffect(
    () =>
      onGoTo((target) => {
        if (target === 'login' && getAdminSession()) navigate({ name: 'admin' });
        else if (target === 'login' && getSession()) navigate({ name: 'profile' });
        else navigate({ name: target });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // What the person opens is kept as a step for bug reports, and counted (anonymously) for the dashboard.
  useEffect(() => {
    recordStep('screen', `Opened the ${screen.name} screen`);
    setReportContext({ screen: screen.name, mode: screen.name === 'game' ? screen.mode : '' });
    if (screen.name !== 'login' && screen.name !== 'admin' && screen.name !== 'reactions' && screen.name !== 'profile') track('screen', { screen: screen.name });
  }, [screen.name]);

  // A signed-in player's default language (set on the profile) is used when they sign in, and when they change it there.
  // Changing the language in settings or in a game afterwards still works: this only runs when the account's choice changes.
  const accountLanguage = account?.language ?? null;
  const loginKey = session ? session.token.slice(-16) : null;
  useEffect(() => {
    if (!loginKey || !accountLanguage) return;
    // Once per sign-in (and again if the default is changed), not on every page refresh.
    const mark = `${loginKey}:${accountLanguage}`;
    try {
      if (window.localStorage.getItem('chintapikkala.langApplied') === mark) return;
      window.localStorage.setItem('chintapikkala.langApplied', mark);
    } catch {
      // Storage disabled: apply anyway.
    }
    const now = loadSettings();
    if (now.language === accountLanguage) return;
    const next = { ...now, language: accountLanguage };
    saveSettings(next);
    setSettings(next);
  }, [loginKey, accountLanguage]);

  // A signed-in player opening the game for the day: the login streak counts and pays a few coins.
  useEffect(() => {
    if (!session || isAdmin) return;
    void claimLoginStreak().then((r) => {
      if (r) { notify(t('Day {n} in a row! +{c} coins', { n: r.streak, c: r.coins }), 'ok'); void refreshCoins(); }
    });
  }, [session, isAdmin]);

  // Friends see what a signed-in player is doing: in the game, in a lobby, or playing. A beat every 20 seconds.
  const watching = screen.name === 'game' && !!screen.spectating;
  const activity: 'online' | 'lobby' | 'playing' = screen.name === 'lobby' ? 'lobby' : screen.name === 'game' && !watching ? 'playing' : 'online';
  // The room a friend could watch: only an online game this player is really playing in.
  const playingRoom = screen.name === 'game' && screen.mode === 'online' && !watching ? screen.transport.currentRoomId?.() ?? undefined : undefined;
  const hideStatus = !!settings.appearOffline;
  useEffect(() => {
    if (!session || isAdmin) return;
    void sendPresence(activity, hideStatus, playingRoom);
    const timer = window.setInterval(() => void sendPresence(activity, hideStatus, playingRoom), 8000);
    return () => window.clearInterval(timer);
  }, [session, isAdmin, activity, hideStatus, playingRoom]);

  // A friend's challenge: shown on every screen but a game in progress, with a button that goes straight into their room.
  const invites = useInvites();
  const challenge = screen.name === 'game' ? null : (invites[0] ?? null);
  const acceptChallenge = () => {
    if (!challenge) return;
    const { id } = challenge;
    // A private room's invitation carries its passcode after a colon.
    const [roomId, invitedPass] = challenge.roomId.split(':');
    void answerInvite(id);
    if (screen.name === 'lobby') {
      void screen.transport.disconnect();
      forgetActiveRoom();
    }
    void joinOnline(roomId, chosenDisplayName(account), invitedPass);
  };

  const home = () => {
    setError(null);
    if ((screen.name === 'game' && screen.mode === 'online') || screen.name === 'lobby') {
      void screen.transport.disconnect();
      forgetActiveRoom(); // left on purpose: no "continue" prompt
    }
    navigate({ name: 'home' });
    setSettings(loadSettings());
    // Leaving a bet room gives the stake back (or not): read the balance again.
    setTimeout(() => void refreshCoins(), 1200);
  };

  const startLocal = async (req: SetupRequest, testMode: boolean) => {
    setError(null);
    try {
      const transport = new LocalGameTransport({ allowTestThrows: testMode });
      await transport.createRoom(req);
      rememberNames(req.names);
      // The setup board grows into the game board inside a view transition.
      navigate({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the game.');
    }
  };

  /** Team Up on one device: each team is a seat, and the device passes between the teams. */
  const startLocalTeam = async (layout: TeamLayout, names: string[]) => {
    setError(null);
    try {
      rememberNames(names.filter((n, i) => n !== `Player ${i + 1}`));
      const transport = new LocalGameTransport({ allowTestThrows: testMode });
      await transport.createTeamGame(layout, testMode, names, true);
      navigate({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null, presencePlayers: layout.slots.flat().length });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the game.');
    }
  };

  /** Rematch on this device: the same players and rules, a fresh board. */
  const [gameKey, setGameKey] = useState(0);
  const rematch = (config: GameConfig) => {
    clearGame();
    const transport = new LocalGameTransport({ state: createGame(config), allowTestThrows: config.allowTestThrows });
    setGameKey((k) => k + 1);
    setScreen((current) => ({
      name: 'game',
      transport,
      mode: 'local',
      mySeat: null,
      inviteLink: null,
      presencePlayers: current.name === 'game' ? current.presencePlayers : undefined,
    }));
  };

  // Closed the page or switched apps in the middle of an online game, without leaving: offer to carry on.
  // Guests and signed-in players alike: the seat token is kept on this device.
  const [resumeRoom, setResumeRoom] = useState<string | null>(null);
  useEffect(() => {
    const code = recallActiveRoom();
    if (!code || !recallRoomToken(code) || roomFromUrl()) return;
    let cancelled = false;
    fetch(`${API_BASE}/api/rooms/${code}/info`)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) setResumeRoom(code);
        else if (res.status === 404) forgetActiveRoom(); // the room has closed
      })
      .catch(() => undefined); // offline: ask again next time
    return () => {
      cancelled = true;
    };
  }, []);

  const continueLocal = () => {
    const saved = loadGame();
    if (!saved) {
      navigate({ name: 'home' });
      return;
    }
    const transport = new LocalGameTransport({ state: saved, allowTestThrows: saved.config.allowTestThrows });
    navigate({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null });
  };

  /** New game: the game gathers into the table, the board shrinks back, and the setup opens. */
  const newGame = () => {
    clearGame();
    setError(null);
    setGameLeaving(true);
    setTimeout(() => {
      withViewTransition(() => {
        setGameLeaving(false);
        setScreen({ name: 'setup' });
        pushRoute({ name: 'setup' });
      }, 'game-exit');
    }, GAME_EXIT_MS);
  };

  /** Creates the room the player set up; the creator is the first player. Then the lobby waits for the others. */
  const createOnline = async (setup: OnlineSetup, name: string, bet?: number) => {
    setBusy(true);
    setError(null);
    try {
      const transport = new WebSocketTransport(API_BASE, WS_BASE);
      const info = await transport.createRoom(setup, name, bet);
      rememberActiveRoom(info.roomId);
      navigate({ name: 'lobby', transport, roomId: info.roomId, seat: info.seat, link: inviteLink(info.roomId) }); // the lobby adds the passcode once the room reports it
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the room.');
    } finally {
      setBusy(false);
    }
  };

  /** Joins by code. A player who opened the room before on this device gets their seat back (no name needed). */
  const joinOnline = async (roomId: string, name: string, passcode?: string) => {
    setBusy(true);
    setError(null);
    try {
      const transport = new WebSocketTransport(API_BASE, WS_BASE);
      const info = await transport.joinRoom(roomId, undefined, name, passcode);
      rememberActiveRoom(roomId);
      navigate({ name: 'lobby', transport, roomId, seat: info.seat, link: inviteLink(roomId) });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not join the room.';
      setError(message);
      notify(tError(message), 'error'); // also visible when the join began from a friend's challenge, on any screen
    } finally {
      setBusy(false);
    }
  };

  /** Watches a game by code, without playing. Only a game that has started can be watched. */
  const watchOnline = async (roomId: string, name: string, passcode?: string) => {
    setBusy(true);
    setError(null);
    const transport = new WebSocketTransport(API_BASE, WS_BASE);
    try {
      await transport.watchRoom?.(roomId, name, passcode);
      // The first update says whether the game has begun.
      const first = await new Promise<RoomUpdate | null>((resolve) => {
        const timer = window.setTimeout(() => { off(); resolve(null); }, 4000);
        const off = transport.subscribeToUpdates((u) => { window.clearTimeout(timer); off(); resolve(u); });
      });
      if (!first) throw new Error('Could not load that game.');
      if (first.waitingFor.length > 0 || (first.lobby && !first.lobby.started)) throw new Error('That game has not started yet. Try again once the players are in.');
      navigate({ name: 'game', transport, mode: 'online', mySeat: null, inviteLink: null, spectating: true });
    } catch (e) {
      void transport.disconnect();
      const message = e instanceof Error ? e.message : 'Could not watch that game.';
      setError(message);
      notify(tError(message), 'error');
    } finally {
      setBusy(false);
    }
  };

  // "Watch" on a friend in the friends list.
  const watchRef = useRef(watchOnline);
  watchRef.current = watchOnline;
  useEffect(() => {
    const on = (e: Event) => {
      const room = (e as CustomEvent<string>).detail;
      if (screenRef.current.name === 'game' && !screenRef.current.spectating) { notify(t('Finish your own game first.'), 'info'); return; }
      void watchRef.current(room, chosenDisplayName(accountRef.current) || accountRef.current?.displayName || 'Guest');
    };
    window.addEventListener(WATCH_EVENT, on);
    return () => window.removeEventListener(WATCH_EVENT, on);
  }, []);

  // The room is full of players: the game starts.
  const startOnline = (lobby: Extract<Screen, { name: 'lobby' }>, mySeat: number) => {
    navigate({ name: 'game', transport: lobby.transport, mode: 'online', mySeat, myPlayer: lobby.seat, inviteLink: lobby.link });
  };

  // Opened on /game (a refresh during a pass-and-play game): the saved game carries on; with none, go home.
  useEffect(() => {
    if (roomFromUrl() || routeName(window.location.pathname) !== 'game') return;
    if (loadGame()) continueLocal();
    else window.history.replaceState(null, '', '/');
    // Runs once, on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // An address that is not one of ours opens the home page and says so in the address bar.
  useEffect(() => {
    if (!roomFromUrl() && routeName(window.location.pathname) === null) window.history.replaceState(null, '', '/');
  }, []);

  // The browser's Back and Forward buttons: show the screen of the address that came up. A game or room that is
  // left this way is left properly (an online seat is given up like the Home button does).
  useEffect(() => {
    const onPop = () => {
      const cur = screenRef.current;
      if ((cur.name === 'game' && cur.mode === 'online') || cur.name === 'lobby') {
        void cur.transport.disconnect();
        forgetActiveRoom();
      }
      const code = roomFromUrl();
      const name = routeName(window.location.pathname);
      if (code) {
        withViewTransition(() => setScreen({ name: 'online' }), 'back');
      } else if (name === 'game') {
        const saved = loadGame();
        if (saved) {
          const transport = new LocalGameTransport({ state: saved, allowTestThrows: saved.config.allowTestThrows });
          withViewTransition(() => setScreen({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null }), 'game');
        } else withViewTransition(() => setScreen({ name: 'home' }), 'back');
      } else {
        withViewTransition(() => setScreen(plainScreen(name) ?? { name: 'home' }), 'back');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Opened from an invite link on a device that already has a seat in that room: rejoin it straight away.
  // The name goes with it (the player's own name, or the guest's), so a seat that was freed while the page was away is taken again
  // under the right name. A signed-in player waits a moment for their account to load.
  const rejoined = useRef(false);
  const [linkResume, setLinkResume] = useState<string | null>(null);
  const ownName = () => (session ? chosenDisplayName(account) || account?.displayName || 'Player' : guestName());
  useEffect(() => {
    if (rejoined.current) return;
    const code = roomFromUrl();
    if (!code || !recallRoomToken(code)) { rejoined.current = true; return; }
    // Opened from a link on a device that already holds a place in that room (the host who closed the browser, say): ask first.
    // A page reload just carries on.
    const navType = (performance.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined)?.type;
    if (navType !== 'reload' && navType !== 'back_forward') {
      rejoined.current = true;
      setLinkResume(code);
      return;
    }
    if (session && !account) return;
    rejoined.current = true;
    void joinOnline(code, ownName());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, account]);

  if (devCrash) throw new Error('Deliberate test crash (developer tools)');

  const current = screen;
  const finishOneCoin =
    current.name === 'game'
      ? () => {
          const st = current.transport.currentState();
          const coin = st?.coins.find((c) => c.seat === st.currentSeat && c.state !== 'FINISHED');
          if (st && coin) current.transport.sendMove({ type: 'TEST_FINISH_COIN', coinId: coin.id }, st.version);
        }
      : undefined;

  const devItems = (
    <DevItems
      testMode={testMode}
      onTestMode={(on) => {
        const next = { ...settings, defaultTestMode: on };
        saveSettings(next);
        setSettings(next);
      }}
      onCrash={() => setDevCrash(true)}
      onFinishCoin={finishOneCoin}
    />
  );
  // Screens without their own bar get one: Home on the left, the menu (with developer tools) on the right.
  const hasOwnBar = screen.name === 'login' || screen.name === 'admin' || screen.name === 'reactions' || screen.name === 'profile' || screen.name === 'home' || screen.name === 'game' || screen.name === 'setup' || screen.name === 'teamup' || screen.name === 'teamchoice' || screen.name === 'about';
  // The lobby has its own "Leave room" button, so it does not need the top bar.
  const page = renderPage();
  return (
    <>
      {page}
      {!hasOwnBar && <ScreenBar onHome={home} />}
      {settingsPopup && screen.name === 'home' && <SettingsPopup originX={settingsPopup.x} onClose={() => setSettingsPopup(null)} devItems={devItems} />}
      <DoomsdayFx />
      <FeedbackHost />
      <ToastHost />
      {linkResume && !gate && (
        <ConfirmDialog
          title="Room already running"
          message="You already have a place in this room. Continue to rejoin it."
          confirmLabel="Continue"
          cancelLabel="Not now"
          onConfirm={() => {
            const code = linkResume;
            setLinkResume(null);
            void joinOnline(code, ownName());
          }}
          onCancel={() => {
            setLinkResume(null);
            window.history.replaceState(null, '', '/');
            setScreen({ name: 'home' });
          }}
        />
      )}
      {resumeRoom && screen.name === 'home' && !gate && (
        <ConfirmDialog
          title="Continue your game?"
          message="You have an online game in progress. Rejoin to carry on where you left off."
          confirmLabel="Continue game"
          cancelLabel="Not now"
          onConfirm={() => {
            const code = resumeRoom;
            setResumeRoom(null);
            void joinOnline(code, '');
          }}
          onCancel={() => setResumeRoom(null)}
        />
      )}
      {gate && (
        <WelcomeGate
          onGuest={() => setGate(false)}
          onSignIn={() => {
            setGate(false);
            navigate({ name: 'login' });
          }}
        />
      )}
      {challenge && (
        <div className="challenge-toast" role="alertdialog" aria-label={t('Challenge')}>
          <span><b>{challenge.displayName}</b> {t('is challenging you. Join their room?')}</span>
          <span className="challenge-actions">
            <button type="button" className="btn-primary btn-small" onClick={acceptChallenge}>{t('Join')}</button>
            <button type="button" className="btn-small is-quiet" onClick={() => void answerInvite(challenge.id)}>{t('Not now')}</button>
          </span>
        </div>
      )}
      {signInNote && (
        <div className="signin-toast" role="alert">
          {tError(signInNote)}
          <button type="button" onClick={() => setSignInNote(null)} aria-label={t('Close')}>
            ×
          </button>
        </div>
      )}
    </>
  );

  function renderPage() {
  switch (screen.name) {
    case 'home':
      return (
        <HomeScreen
          canContinue={loadGame() !== null}
          onStart={() => navigate({ name: 'setup' })}
          onContinue={continueLocal}
          onOnline={() => navigate({ name: 'online' })}
          onSignIn={() => navigate({ name: 'login' })}
          onTeamUp={() => navigate({ name: 'teamchoice' })}
          onPreview={() => navigate({ name: 'preview' })}
          onHistory={() => navigate({ name: 'history' })}
          onRules={() => navigate({ name: 'rules' })}
          onGuide={() => navigate({ name: 'guide' })}
          onAbout={() => navigate({ name: 'about' })}
          onSettings={(x) => ((typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1024px)').matches) ? setSettingsPopup({ x: x ?? window.innerWidth / 2 }) : navigate({ name: 'settings' }))}
          liveTotal={live ? live.total : null}
          totalVisits={visitTotals ? visitTotals.visits : null}
        />
      );
    case 'setup':
      return (
        <>
          {error && <p role="alert" className="error-text">{tError(error)}</p>}
          <SetupScreen
            defaultTestMode={testMode}
            defaultName={chosenDisplayName(account)}
            onStart={startLocal}
            onBack={home}
          />
        </>
      );
    case 'teamup':
      return (
        <>
          <main className="online">
            <section className="online-card online-card-wide" aria-labelledby="team-local-title">
              <button type="button" className="online-back" onClick={() => navigate({ name: 'teamchoice' })} aria-label={t('Back')}>
                <Ico name="back" size={18} />
              </button>
              <h1 id="team-local-title">{t('Team Up on one device')}</h1>
              {error && <p role="alert" className="online-error">{tError(error)}</p>}
              <LocalTeamSetup onStart={startLocalTeam} busy={busy} />
            </section>
          </main>
        </>
      );
    case 'teamchoice':
      return (
        <TeamUpChoice
          onBack={home}
          onPassAndPlay={() => navigate({ name: 'teamup' })}
          onOnline={() => navigate({ name: 'teamonline' })}
        />
      );
    case 'online':
      return (
        <OnlineEntry
          defaultName={chosenDisplayName(account)}
          initialCode={roomFromUrl()}
          initialPasscode={passFromUrl()}
          mode="standard"
          onSignIn={() => navigate({ name: 'login' })}
          onCreate={createOnline}
          onJoin={joinOnline}
          onWatch={watchOnline}
          onBack={home}
          error={error}
          busy={busy}
        />
      );
    case 'teamonline':
      return (
        <OnlineEntry
          defaultName={chosenDisplayName(account)}
          initialCode={roomFromUrl()}
          initialPasscode={passFromUrl()}
          mode="team"
          onSignIn={() => navigate({ name: 'login' })}
          onCreate={createOnline}
          onJoin={joinOnline}
          onWatch={watchOnline}
          onBack={() => navigate({ name: 'teamchoice' })}
          error={error}
          busy={busy}
        />
      );
    case 'lobby':
      return (
        <OnlineLobby
          key={screen.roomId}
          transport={screen.transport}
          roomId={screen.roomId}
          seat={screen.seat}
          link={screen.link}
          onReady={(mySeat) => startOnline(screen, mySeat)}
          apiBase={API_BASE}
          onLeave={home}
        />
      );
    case 'preview':
      return <BoardPreviewScreen onBack={home} />;
    case 'history':
      return <HistoryScreen onBack={home} />;
    case 'rules':
      return <RulesScreen onBack={home} />;
    case 'about':
      return <AboutScreen onHome={home} />;
    case 'guide':
      return (
        <HowToPlayGuide
          onBack={home}
          onRules={() => navigate({ name: 'rules' })}
          onStart={() => navigate({ name: 'setup' })}
          onPractice={() => navigate({ name: 'practice' })}
        />
      );
    case 'practice':
      return <PracticeScreen onBack={home} onGuide={() => navigate({ name: 'guide' })} onStart={() => navigate({ name: 'setup' })} />;
    case 'settings':
      return <SettingsScreen onBack={home} devItems={devItems} />;
    case 'login':
      return <SignInScreen onBack={home} onDone={(a) => {
        // A guest who chose "Sign in" on a room link goes back to that room and joins with their account name.
        let pending: string | null = null;
        try { pending = window.sessionStorage.getItem(PENDING_ROOM); window.sessionStorage.removeItem(PENDING_ROOM); } catch { /* ignore */ }
        if (pending) {
          window.history.replaceState(null, '', `/?room=${pending}`);
          setScreen({ name: 'online' });
          return;
        }
        navigate({ name: a.displayName === 'Player' ? 'profile' : 'home' });
      }} />;
    case 'admin':
      return <AdminDashboard onBack={home} />;
    case 'reactions':
      return <ReactionsPage onBack={home} />;
    case 'profile':
      return <ProfileScreen onBack={home} onAnalytics={() => navigate({ name: 'admin' })} onReactions={() => navigate({ name: 'reactions' })} onSignedOut={home} />;
    case 'game':
      return (
        <GameScreen
          key={gameKey}
          transport={screen.transport}
          mode={screen.mode}
          mySeat={screen.mySeat}
          myPlayer={screen.myPlayer ?? null}
          settings={settings}
          inviteLink={screen.inviteLink}
          onHome={home}
          onSignIn={() => navigate({ name: 'login' })}
          spectating={screen.spectating}
          onNewGame={newGame}
          onRematch={screen.mode === 'local' ? rematch : undefined}
          leaving={gameLeaving}
          apiBase={API_BASE}
          presencePlayers={screen.presencePlayers}
        />
      );
  }
  }
}
