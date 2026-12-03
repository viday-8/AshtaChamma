import { useEffect, useState } from 'react';
import { GameScreen } from './ui/screens/GameScreen';
import { SetupScreen } from './ui/screens/SetupScreen';
import { OnlineEntry, OnlineLobby } from './ui/screens/OnlineScreen';
import { BoardPreviewScreen, HistoryScreen, HomeScreen, HowToPlayScreen, SettingsScreen } from './ui/screens/InfoScreens';
import { LocalGameTransport, recallRoomToken, WebSocketTransport, type GameTransport } from './net/transport';
import { clearGame, loadGame, loadSettings, rememberNames, saveSettings, type Settings } from './persist/store';
import type { SetupRequest } from './game/playerConfig';
import { DevItems } from './ui/DevMenu';
import { ScreenBar } from './ui/ScreenBar';
import { GAME_EXIT_MS, withViewTransition } from './ui/viewTransition';

/** Where the room server runs. Dev defaults to the local Worker; production can set VITE_API_URL. */
const API_BASE: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? (import.meta.env.DEV ? 'http://localhost:8787' : '');
const WS_BASE: string = API_BASE
  ? API_BASE.replace(/^http/, 'ws')
  : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;

/** Online play is two human players, no bots. */
const ONLINE_SETUP: SetupRequest = { totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false };

type Screen =
  | { name: 'home' }
  | { name: 'setup' }
  | { name: 'teamup' }
  | { name: 'online' }
  | { name: 'lobby'; transport: GameTransport; roomId: string; seat: number | null; link: string }
  | { name: 'preview' }
  | { name: 'history' }
  | { name: 'howto' }
  | { name: 'settings' }
  | { name: 'game'; transport: GameTransport; mode: 'local' | 'online'; mySeat: number | null; inviteLink: string | null };

function roomFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('room');
}

/** The link another player opens to join this room. */
function inviteLink(roomId: string): string {
  return `${window.location.origin}${window.location.pathname}?room=${roomId}`;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => (roomFromUrl() ? { name: 'online' } : { name: 'home' }));
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Developer tool: throws during render, to check the error screen. */
  const [devCrash, setDevCrash] = useState(false);
  const [gameLeaving, setGameLeaving] = useState(false);
  /** Every screen change animates: the old screen fades and slides out, the new one comes in. */
  const navigate = (next: Screen) => withViewTransition(() => setScreen(next));

  const home = () => {
    setError(null);
    if ((screen.name === 'game' && screen.mode === 'online') || screen.name === 'lobby') {
      void screen.transport.disconnect();
      window.history.replaceState(null, '', window.location.pathname);
    }
    navigate({ name: 'home' });
    setSettings(loadSettings());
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
      });
    }, GAME_EXIT_MS);
  };

  /** Creates a two-player room; the creator is the first player. Then the lobby waits for the other. */
  const createOnline = async (name: string) => {
    setBusy(true);
    setError(null);
    try {
      const transport = new WebSocketTransport(API_BASE, WS_BASE);
      const info = await transport.createRoom(ONLINE_SETUP, name);
      window.history.replaceState(null, '', `?room=${info.roomId}`);
      navigate({ name: 'lobby', transport, roomId: info.roomId, seat: info.seat, link: inviteLink(info.roomId) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the room.');
    } finally {
      setBusy(false);
    }
  };

  /** Joins by code. A player who opened the room before on this device gets their seat back (no name needed). */
  const joinOnline = async (roomId: string, name: string) => {
    setBusy(true);
    setError(null);
    try {
      const transport = new WebSocketTransport(API_BASE, WS_BASE);
      const info = await transport.joinRoom(roomId, undefined, name);
      window.history.replaceState(null, '', `?room=${roomId}`);
      navigate({ name: 'lobby', transport, roomId, seat: info.seat, link: inviteLink(roomId) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join the room.');
    } finally {
      setBusy(false);
    }
  };

  // The room is full of players: the game starts.
  const startOnline = (lobby: Extract<Screen, { name: 'lobby' }>) => {
    navigate({ name: 'game', transport: lobby.transport, mode: 'online', mySeat: lobby.seat, inviteLink: lobby.link });
  };

  // Opened from an invite link on a device that already has a seat in that room: rejoin it straight away.
  useEffect(() => {
    const code = roomFromUrl();
    if (code && recallRoomToken(code)) void joinOnline(code, '');
    // Runs once, on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      testMode={settings.defaultTestMode}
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
  const hasOwnBar = screen.name === 'home' || screen.name === 'game' || screen.name === 'setup' || screen.name === 'teamup';
  // The lobby has its own "Leave room" button, so it does not need the top bar.
  const page = renderPage();
  return (
    <>
      {page}
      {!hasOwnBar && <ScreenBar onHome={home} dev={devItems} />}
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
          onTeamUp={() => navigate({ name: 'teamup' })}
          onPreview={() => navigate({ name: 'preview' })}
          onHistory={() => navigate({ name: 'history' })}
          onHowTo={() => navigate({ name: 'howto' })}
          onSettings={() => navigate({ name: 'settings' })}
          devItems={devItems}
        />
      );
    case 'setup':
      return (
        <>
          {error && <p role="alert" className="error-text">{error}</p>}
          <SetupScreen
            defaultTestMode={settings.defaultTestMode}
            onStart={startLocal}
            onBack={home}
          />
        </>
      );
    case 'teamup':
      return (
        <SetupScreen
          mode="team"
          defaultTestMode={settings.defaultTestMode}
          onStart={startLocal}
          onBack={home}
        />
      );
    case 'online':
      return (
        <OnlineEntry
          initialCode={roomFromUrl()}
          onCreate={createOnline}
          onJoin={joinOnline}
          onBack={home}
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
          onReady={() => startOnline(screen)}
          onLeave={home}
        />
      );
    case 'preview':
      return <BoardPreviewScreen onBack={home} />;
    case 'history':
      return <HistoryScreen onBack={home} />;
    case 'howto':
      return <HowToPlayScreen onBack={home} />;
    case 'settings':
      return <SettingsScreen onBack={home} />;
    case 'game':
      return (
        <GameScreen
          transport={screen.transport}
          mode={screen.mode}
          mySeat={screen.mySeat}
          settings={settings}
          inviteLink={screen.inviteLink}
          onHome={home}
          onNewGame={newGame}
          devItems={devItems}
          leaving={gameLeaving}
        />
      );
  }
  }
}
