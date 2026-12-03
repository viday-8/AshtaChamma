import { useState } from 'react';
import { GameScreen } from './ui/screens/GameScreen';
import { SetupScreen } from './ui/screens/SetupScreen';
import { OnlineScreen } from './ui/screens/OnlineScreen';
import { BoardPreviewScreen, HistoryScreen, HomeScreen, HowToPlayScreen, SettingsScreen } from './ui/screens/InfoScreens';
import { LocalGameTransport, WebSocketTransport, type GameTransport } from './net/transport';
import { clearGame, loadGame, loadSettings, rememberNames, saveSettings, type Settings } from './persist/store';
import type { SetupRequest } from './game/playerConfig';
import { DevMenu } from './ui/DevMenu';
import { GAME_EXIT_MS, withViewTransition } from './ui/viewTransition';

/** Where the room server runs. Dev defaults to the local Worker; production can set VITE_API_URL. */
const API_BASE: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? (import.meta.env.DEV ? 'http://localhost:8787' : '');
const WS_BASE: string = API_BASE
  ? API_BASE.replace(/^http/, 'ws')
  : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;

type Screen =
  | { name: 'home' }
  | { name: 'setup' }
  | { name: 'teamup' }
  | { name: 'online' }
  | { name: 'preview' }
  | { name: 'history' }
  | { name: 'howto' }
  | { name: 'settings' }
  | { name: 'game'; transport: GameTransport; mode: 'local' | 'online'; mySeat: number | null; inviteLink: string | null };

function roomFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('room');
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => (roomFromUrl() ? { name: 'online' } : { name: 'home' }));
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Developer tool: throws during render, to check the error screen. */
  const [devCrash, setDevCrash] = useState(false);
  const [gameLeaving, setGameLeaving] = useState(false);

  const home = () => {
    setError(null);
    if (screen.name === 'game' && screen.mode === 'online') {
      void screen.transport.disconnect();
      window.history.replaceState(null, '', window.location.pathname);
    }
    setScreen({ name: 'home' });
    setSettings(loadSettings());
  };

  const startLocal = async (req: SetupRequest, testMode: boolean) => {
    setError(null);
    try {
      const transport = new LocalGameTransport({ allowTestThrows: testMode });
      await transport.createRoom(req);
      rememberNames(req.names);
      // The setup board grows into the game board inside a view transition.
      withViewTransition(() => setScreen({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the game.');
    }
  };

  const continueLocal = () => {
    const saved = loadGame();
    if (!saved) {
      setScreen({ name: 'home' });
      return;
    }
    const transport = new LocalGameTransport({ state: saved, allowTestThrows: saved.config.allowTestThrows });
    setScreen({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null });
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

  const createOnline = async (req: SetupRequest) => {
    setBusy(true);
    setError(null);
    try {
      const transport = new WebSocketTransport(API_BASE, WS_BASE);
      const info = await transport.createRoom(req);
      const invite = `${window.location.origin}${window.location.pathname}?room=${info.roomId}`;
      window.history.replaceState(null, '', `?room=${info.roomId}`);
      setScreen({ name: 'game', transport, mode: 'online', mySeat: info.seat, inviteLink: invite });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the room.');
    } finally {
      setBusy(false);
    }
  };

  const joinOnline = async (roomId: string) => {
    setBusy(true);
    setError(null);
    try {
      const transport = new WebSocketTransport(API_BASE, WS_BASE);
      const info = await transport.joinRoom(roomId);
      const invite = `${window.location.origin}${window.location.pathname}?room=${roomId}`;
      window.history.replaceState(null, '', `?room=${roomId}`);
      setScreen({ name: 'game', transport, mode: 'online', mySeat: info.seat, inviteLink: invite });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join the room.');
    } finally {
      setBusy(false);
    }
  };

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

  const page = renderPage();
  return (
    <>
      {page}
      <DevMenu
        testMode={settings.defaultTestMode}
        onTestMode={(on) => {
          const next = { ...settings, defaultTestMode: on };
          saveSettings(next);
          setSettings(next);
        }}
        onCrash={() => setDevCrash(true)}
        onFinishCoin={finishOneCoin}
      />
    </>
  );

  function renderPage() {
  switch (screen.name) {
    case 'home':
      return (
        <HomeScreen
          canContinue={loadGame() !== null}
          onStart={() => setScreen({ name: 'setup' })}
          onContinue={continueLocal}
          onOnline={() => setScreen({ name: 'online' })}
          onTeamUp={() => setScreen({ name: 'teamup' })}
          onPreview={() => setScreen({ name: 'preview' })}
          onHistory={() => setScreen({ name: 'history' })}
          onHowTo={() => setScreen({ name: 'howto' })}
          onSettings={() => setScreen({ name: 'settings' })}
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
        <OnlineScreen
          initialRoomId={roomFromUrl()}
          onCreate={createOnline}
          onJoin={joinOnline}
          onBack={home}
          error={error}
          busy={busy}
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
          leaving={gameLeaving}
        />
      );
  }
  }
}
