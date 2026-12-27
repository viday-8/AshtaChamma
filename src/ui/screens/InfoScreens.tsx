import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAdminSession, useSession } from '../../admin/session';
import { AdminPulse } from '../../admin/AdminPulse';
import { BoostBanner, BroadcastBanner } from '../BoostBanner';
import { formatClock } from '../../game/gameClock';
import { fetchAccountHistory } from '../../account/account';
import { LiveCount } from '../LiveCount';
import { Collapse } from '../Collapse';
import { notify } from '../toastBus';
import { ThemesAdmin } from '../../admin/ThemesAdmin';
import { useSiteTheme } from '../../theme/siteThemeStore';
import { RulesList } from '../RulesList';
import { useChaseCoins } from '../homeCoins';
import { Odometer } from '../Odometer';
import { VersionTag } from '../VersionTag';
import { AccountMenu, AccountMenuItems, LogoutItem, MenuFace } from '../AccountMenu';
import { MenuIcon, MenuItem } from '../MenuItems';
import { useLayoutSync } from '../../account/layoutSync';
import { DEVICES, EMPTY_LAYOUT, LAYOUT_CHOICES, currentDevice, isCustomised, loadChoice, loadLayout, saveChoice, saveLayout, type LayoutChoice } from '../layoutPrefs';
import { useExclusiveMenu } from '../menuBus';
import platformLogo from '../../assets/platform-logo.png';
import { ConfirmDialog } from '../ConfirmDialog';
import { Board, type BoardSeat } from '../Board';

import { SAFE_CELLS_VERIFIED } from '../../game/boardConfig';
import { PLAYER_1_PATH, ROUTE_LENGTH, routeForSide, validateRoute } from '../../game/pathConfig';
import { SEAT_SIDES } from '../../game/playerConfig';
import { applyFeedbackSettings } from '../sound';
import { applyAccessibility } from '../accessibility';
import { LANGUAGES, setLanguage, t } from '../../i18n';
import { setAnalyticsEnabled } from '../../diagnostics/analytics';
import { clearHistory, loadHistory, loadSettings, saveSettings, PALETTES, type Settings } from '../../persist/store';
import { HOME_SIDES } from '../../game/boardConfig';
import { Ico, type IcoName } from '../Ico';

/* ── Home-screen icons (inline, no dependency) ── */
export const Icon = {
  rules: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v14" /><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" /></svg>
  ),
  online: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" /></svg>
  ),
  team: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
  ),
  board: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></svg>
  ),
  history: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l4 2" /></svg>
  ),
  howto: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>
  ),
  play: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.8v16.4a1 1 0 0 0 1.5.86l14-8.2a1 1 0 0 0 0-1.72l-14-8.2A1 1 0 0 0 6 3.8z" fill="currentColor" stroke="none" /></svg>
  ),
  resume: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m10 8 6 4-6 4z" /></svg>
  ),
};

/** Decorative seeds drifting behind the hero. Purely visual, hidden from screen readers. */
const DRIFT_SEEDS: { x: number; y: number; s: number; d: number; r: number }[] = [
  { x: 8, y: 14, s: 1.0, d: 0, r: -24 }, { x: 88, y: 10, s: 0.7, d: 1.4, r: 18 },
  { x: 14, y: 72, s: 0.8, d: 2.2, r: 40 }, { x: 82, y: 68, s: 1.2, d: 0.6, r: -12 },
  { x: 50, y: 88, s: 0.6, d: 3.1, r: 60 }, { x: 93, y: 40, s: 0.55, d: 1.9, r: 8 },
  { x: 4, y: 44, s: 0.6, d: 2.7, r: -50 },
];

/** A light chalk doodle behind the home screen: the board draws itself, and a few coins wander over it. Only CSS animation. */
function HomeDoodle() {
  const cells = [0, 1, 2, 3, 4, 5, 6, 7];
  const svg = useRef<SVGSVGElement>(null);
  useChaseCoins(svg, (colour) => t('{name} wins!', { name: t(colour) }));
  return (
    <div className="home-doodle" aria-hidden="true">
      <svg ref={svg} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">
        <g className="chalk">
          {cells.map((i) => <path key={`h${i}`} d={`M60 ${60 + i * 40}H340`} pathLength="1" style={{ animationDelay: `${i * 0.18}s` }} />)}
          {cells.map((i) => <path key={`v${i}`} d={`M${60 + i * 40} 60V340`} pathLength="1" style={{ animationDelay: `${1.4 + i * 0.18}s` }} />)}
          <path d="M100 100 180 180M180 100 100 180" pathLength="1" style={{ animationDelay: '3s' }} />
          <path d="M220 220 300 300M300 220 220 300" pathLength="1" style={{ animationDelay: '3.4s' }} />
          <path d="M20 372q40-14 70 0t70 0" pathLength="1" className="scribble" style={{ animationDelay: '4s' }} />
          <path d="M250 30q40 14 70 0t60 0" pathLength="1" className="scribble" style={{ animationDelay: '4.4s' }} />
        </g>
        <circle className="wander w1" cx="100" cy="100" r="9" />
        <circle className="wander w2" cx="300" cy="140" r="9" />
        <circle className="wander w3" cx="140" cy="300" r="9" />
        <circle className="wander w4" cx="260" cy="260" r="9" />
        <text className="home-win" x="200" y="200" textAnchor="middle">🏆</text>
      </svg>
    </div>
  );
}

function DriftSeed({ s }: { s: (typeof DRIFT_SEEDS)[number] }) {
  return (
    <span
      className="drift-seed"
      style={{ left: `${s.x}%`, top: `${s.y}%`, '--sz': `${s.s * 46}px`, animationDelay: `${-s.d}s`, transform: `rotate(${s.r}deg)` } as React.CSSProperties}
    >
      <svg viewBox="0 0 40 60" aria-hidden="true">
        <defs>
          <radialGradient id="drift-body" cx="34%" cy="28%" r="78%">
            <stop offset="0%" stopColor="#c08a58" />
            <stop offset="45%" stopColor="#7d4a25" />
            <stop offset="100%" stopColor="#261308" />
          </radialGradient>
        </defs>
        <path d="M20 2 C34 16 34 44 20 58 C6 44 6 16 20 2 Z" fill="url(#drift-body)" stroke="#23120a" strokeWidth="1.2" />
        <ellipse cx="16" cy="24" rx="4.5" ry="8" fill="#fff6d6" opacity="0.55" />
      </svg>
    </span>
  );
}

/** The home screen: a title banner with the start button, the other choices at the bottom, and a top bar. */
export function HomeScreen(props: {
  /** Players in play right now, on every device and mode. Null when the server cannot be reached. */
  liveTotal: number | null;
  /** Every visit the game has had, or null when the server cannot say. */
  totalVisits: number | null;
  canContinue: boolean;
  onStart: () => void;
  onContinue: () => void;
  onOnline: () => void;
  /** A guest taps "create an account" in the coins pop-up. */
  onSignIn?: () => void;
  onTeamUp: () => void;
  onPreview: () => void;
  onHistory: () => void;
  onRules: () => void;
  onGuide: () => void;
  onAbout: () => void;
  onSettings: (originX?: number) => void;
  /** Developer tools, shown inside the menu (development builds only). */
  devItems?: React.ReactNode;
}) {
  const homeSession = useSession();
  const adminSession = useAdminSession();
  const [menuOpen, setMenuOpenRaw] = useExclusiveMenu('home');
  const setMenuOpen = (open: boolean | ((o: boolean) => boolean)) => setMenuOpenRaw(typeof open === 'function' ? open(menuOpen) : open);
  // Tapping anywhere outside the open menu (or pressing Escape) closes it.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.home-menu-wrap')) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  const go = (fn: () => void) => () => {
    setMenuOpen(false);
    fn();
  };

  /** Pointer position over the banner: a soft tilt and a glow that follow the mouse (desktop). */
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    e.currentTarget.style.setProperty('--mx', `${x * 100}%`);
    e.currentTarget.style.setProperty('--my', `${y * 100}%`);
    e.currentTarget.style.setProperty('--tx', `${(x - 0.5) * 8}deg`);
    e.currentTarget.style.setProperty('--ty', `${-(y - 0.5) * 8}deg`);
  };
  const onLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--tx', '0deg');
    e.currentTarget.style.setProperty('--ty', '0deg');
  };

  const siteTheme = useSiteTheme();
  return (
    <main className="home-page home-gold">
      <HomeDoodle />
      <div className="drift-layer" aria-hidden="true">
        {DRIFT_SEEDS.map((s, i) => (
          <DriftSeed key={i} s={s} />
        ))}
      </div>

      <div className="home-topbar">
        <button type="button" className="icon-round" aria-label={t('Game history')} title={t('Game history')} onClick={props.onHistory}>
          <span className="icon-svg">{Icon.history}</span>
        </button>
        <button type="button" className="icon-round" aria-label={t('Rules')} title={t('Rules')} onClick={props.onRules}>
          <span className="icon-svg">{Icon.rules}</span>
        </button>
        {/* Desktop and tablet: the rest of the buttons sit in the bar, as normal buttons */}
        <button type="button" className="icon-round desktop-only" aria-label={t('Board and routes')} title={t('Board and routes')} onClick={props.onPreview}>
          <span className="icon-svg"><MenuIcon name="board" /></span>
        </button>
        <button type="button" className="icon-round desktop-only" aria-label={t('About')} title={t('About')} onClick={props.onAbout}>
          <span className="icon-svg"><MenuIcon name="about" /></span>
        </button>
        {adminSession && <AdminPulse />}
        {/* The account menu has its own icon on wide screens; on phones its entries are in the burger menu */}
        <span className="account-desktop">
          <AccountMenu />
        </span>
        {/* Phones: the rest goes in the menu */}
        <div className="home-menu-wrap mobile-only">
          <button
            type="button"
            className="icon-round"
            aria-label={t('Menu')}
            aria-expanded={menuOpen}
            aria-controls="home-menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <MenuFace />
          </button>
          {menuOpen && (
            <nav id="home-menu" className="home-menu" aria-label={t('More')}>
              <MenuItem icon="board" label="Board and routes" onClick={go(props.onPreview)} />
              <MenuItem icon="about" label="About" onClick={go(props.onAbout)} />
              <AccountMenuItems onPick={() => setMenuOpen(false)} />
              <LogoutItem onPick={() => setMenuOpen(false)} />
              <VersionTag />
            </nav>
          )}
        </div>
      </div>

      <section className="hero-glass home-banner" onPointerMove={onMove} onPointerLeave={onLeave} aria-labelledby="home-title">
        <div className="hero-sheen" aria-hidden="true" />
        <h1 id="home-title" className="hero-title">
          Ashta Chamma
          <span className="telugu" lang="te">అష్టాచెమ్మా</span>
        </h1>
        {siteTheme === 'doomsday' && <p className="doom-badge">Avengers: Doomsday</p>}
        <p className="hero-lead">{t('Seven seeds, a chalk board and a throw that decides everything.')}</p>
        {siteTheme === 'doomsday' && <p className="doom-tag">{t('Doom walks the board. Bow, or be sent home.')}</p>}
        {props.totalVisits !== null && (
          <p className="total-visits" aria-label={t('Total visits')}>
            {t('Total visits')}: <b><Odometer value={props.totalVisits} /></b>
          </p>
        )}
        <LiveCount count={props.liveTotal} text={(n) => t(n === 1 ? '{n} player in play now' : '{n} players in play now', { n })} />
        <BroadcastBanner />
        <BoostBanner />
        <div className="banner-start">
          <button type="button" className="btn-primary start-big" onClick={props.onStart}>
            <span className="btn-icon">{Icon.play}</span> {t('Pass and play')}
          </button>
          {!homeSession && props.onSignIn && (
            <button type="button" className="btn-glass" onClick={props.onSignIn}>
              <span className="btn-icon"><Ico name="logIn" size={18} /></span> {t('Sign in')}
            </button>
          )}
          {props.canContinue && (
            <button type="button" className="btn-glass" onClick={props.onContinue}>
              <span className="btn-icon">{Icon.resume}</span> {t('Continue game')}
            </button>
          )}
        </div>
      </section>

      <VersionTag corner />
      <img className="home-platform-logo" src={platformLogo} alt="VGames" />

      <nav className="home-choices" aria-label={t('More choices')}>
        <button type="button" className="choice" onClick={props.onOnline}>
          <span className="choice-icon">{Icon.online}</span>
          <span className="choice-label">{t('Play online')}</span>
        </button>
        <button type="button" className="choice" onClick={props.onGuide}>
          <span className="choice-icon">{Icon.howto}</span>
          <span className="choice-label">{t('How to play')}</span>
        </button>
        <button type="button" className="choice" onClick={props.onTeamUp}>
          <span className="choice-icon">{Icon.team}</span>
          <span className="choice-label">{t('Team Up')}</span>
        </button>
        <button type="button" className="choice" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); props.onSettings(r.left + r.width / 2); }}>
          <span className="choice-icon">{Icon.settings}</span>
          <span className="choice-label">{t('Settings')}</span>
        </button>
      </nav>
    </main>
  );
}

export function BoardPreviewScreen({ onBack }: { onBack: () => void }) {
  const [showRoute, setShowRoute] = useState(true);
  const [routeSeat, setRouteSeat] = useState(0);
  const seats: BoardSeat[] = SEAT_SIDES[4].map((side, seat) => ({ seat, name: `Player ${seat + 1}`, side }));
  const side = seats[routeSeat].side;
  const route = routeForSide(side);
  const problems = validateRoute(route, { start: route[0], end: route[route.length - 1] });

  return (
    <main className="screen">
      <h1>{t('Board and routes')}</h1>
      <div className="notice preview-notice">
        <strong>Safe cells: {SAFE_CELLS_VERIFIED ? 'transcribed from the image' : 'UNVERIFIED'}</strong>
        <p>
          The 13 X-marked safe cells were transcribed from the reference board image (reference/board-reference.png).
          Please confirm them against the physical board.
        </p>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={showRoute} onChange={(e) => setShowRoute(e.target.checked)} /> Show route
      </label>{' '}
      <label>
        Route for{' '}
        <select value={routeSeat} onChange={(e) => setRouteSeat(Number(e.target.value))}>
          {seats.map((s) => (
            <option key={s.seat} value={s.seat}>{s.name} ({s.side})</option>
          ))}
        </select>
      </label>
      <p>
        Route check: {problems.length === 0 ? `OK, ${route.length} cells (expected ${ROUTE_LENGTH}).` : problems.join(' ')}
      </p>
      <div className="preview-board">
        <Board seats={seats} coins={[]} routeSeat={showRoute ? routeSeat : null} />
      </div>
      <p className="muted preview-foot">
        Player 1 is the top home. Cell 1 is {PLAYER_1_PATH[0]} and cell {ROUTE_LENGTH} is {PLAYER_1_PATH[ROUTE_LENGTH - 1]}.
        Homes: {HOME_SIDES.join(', ')}.
      </p>
      <div className="button-row">
        <button type="button" className="icon-only" aria-label={t('Back')} title={t('Back')} onClick={onBack}><Ico name="back" size={18} /></button>
      </div>
    </main>
  );
}

export function HistoryScreen({ onBack }: { onBack: () => void }) {
  const session = useSession();
  const [entries, setEntries] = useState(loadHistory());
  const [saved, setSaved] = useState(false);
  // Signed in: the history kept on the account (this device's games are added to it when signing in).
  useEffect(() => {
    if (!session) return;
    let alive = true;
    void fetchAccountHistory().then((items) => {
      if (alive && items) {
        setEntries(items);
        setSaved(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [session]);
  const [askClear, setAskClear] = useState(false);
  return (
    <main className="screen">
      <h1>{t('Game history')}</h1>
      {saved && <p className="muted small">{t('Saved to your account.')}</p>}
      {entries.length === 0 && <p>{t('No finished games yet.')}</p>}
      {entries.length > 0 && (
        <p className="muted small">Latest {Math.min(5, entries.length)} of {entries.length} games.</p>
      )}
      {entries.length > 0 && (
        <table className="history-table">
          <thead>
            <tr><th>{t('Finished')}</th><th>{t('Time')}</th><th>{t('Winner')}</th><th>{t('Players')}</th><th>{t('Kills')}</th><th>{t('Turns')}</th></tr>
          </thead>
          <tbody>
            {entries.slice(0, 5).map((e) => (
              <tr key={e.id}>
                <td>{new Date(e.finishedAt).toLocaleString()}</td>
                <td>{e.seconds === undefined ? '—' : formatClock(e.seconds * 1000)}</td>
                <td>{e.winnerName}</td>
                <td>{e.seatNames.join(', ')}</td>
                <td>{e.captures.join(', ')}</td>
                <td>{e.turns}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="button-row">
        <button type="button" className="icon-only" aria-label={t('Back')} title={t('Back')} onClick={onBack}><Ico name="back" size={18} /></button>
        {entries.length > 0 && (
          <button type="button" onClick={() => setAskClear(true)}>
            {t('Clear history')}
          </button>
        )}
      </div>
      {askClear && (
        <ConfirmDialog
          title="Clear game history?"
          message="All finished games on this device will be deleted."
          confirmLabel="Clear history"
          danger
          onCancel={() => setAskClear(false)}
          onConfirm={() => {
            setAskClear(false);
            clearHistory();
            setEntries([]);
          }}
        />
      )}
    </main>
  );
}

export function RulesScreen({ onBack }: { onBack: () => void }) {
  return (
    <main className="screen prose rules-page">
      <h1>{t('Rules')}</h1>
      <RulesList />
      <p className="muted small">{t('Some details are still pending: how many coins 5, 6 and 7 bring out (assumed one each).')}</p>
      <div className="button-row">
        <button type="button" className="icon-only" aria-label={t('Back')} title={t('Back')} onClick={onBack}><Ico name="back" size={18} /></button>
      </div>
    </main>
  );
}

/** On phones and tablets, Settings opens as a pop-up over the home screen, rising from the Settings button. */
export function SettingsPopup({ originX, onClose, devItems }: { originX: number; onClose: () => void; devItems?: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="settings-popup-overlay" onClick={onClose}>
      <div className="settings-popup-wrap" style={{ '--ox': `${Math.round(originX)}px` } as React.CSSProperties} onClick={(e) => e.stopPropagation()}>
        <SettingsScreen popup onBack={onClose} devItems={devItems} />
      </div>
    </div>
  );
}

export function SettingsScreen({ onBack, devItems, popup }: { onBack: () => void; devItems?: React.ReactNode; popup?: boolean }) {
  const siteTheme = useSiteTheme();
  // Changes are a draft until Save: colours, palette, text size and language are shown as a preview at once,
  // everything else waits. Leaving without saving puts the saved look back.
  const saved = useRef<Settings>(loadSettings());
  const [settings, setSettings] = useState<Settings>(saved.current);
  const [layoutDraft, setLayoutDraft] = useState<LayoutChoice | null>(null);
  const here = currentDevice();
  const isAdmin = !!useAdminSession();
  const changedKeys = (Object.keys(settings) as (keyof Settings)[]).filter((k) => JSON.stringify(settings[k]) !== JSON.stringify(saved.current[k]));
  const dirty = changedKeys.length > 0 || (layoutDraft !== null && layoutDraft !== loadChoice(here));
  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    applyAccessibility(next);
    if (patch.language) setLanguage(next.language);
  };
  useEffect(
    () => () => {
      const real = loadSettings();
      applyAccessibility(real);
      setLanguage(real.language ?? 'en');
    },
    [],
  );
  const save = () => {
    // Only what was changed here is written, on top of the latest saved settings (the developer switches save themselves).
    const next = { ...loadSettings() } as Settings;
    for (const k of changedKeys) (next as unknown as Record<string, unknown>)[k] = settings[k];
    saveSettings(next);
    applyFeedbackSettings(next);
    applyAccessibility(next);
    setAnalyticsEnabled(next.analytics !== false);
    setLanguage(next.language);
    if (layoutDraft !== null) saveChoice(here, layoutDraft);
    saved.current = next;
    setSettings(next);
    setLayoutDraft(null);
    window.dispatchEvent(new Event('ashta-settings-saved'));
    notify(t('Settings saved'));
  };
  const [section, setSection] = useState('gameplay');
  const go = (id: string) => setSection(id);
  // On phones and tablets the card grows and shrinks to fit the chosen tab, smoothly.
  const cardRef = useRef<HTMLDivElement>(null);
  const lastHeight = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    el.style.transition = 'none';
    el.style.height = '';
    const target = el.offsetHeight;
    const from = lastHeight.current;
    lastHeight.current = target;
    if (from === null || from === target || typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 1024px)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.style.height = `${from}px`;
    void el.offsetHeight;
    el.style.transition = 'height 320ms cubic-bezier(0.32, 0.72, 0, 1)';
    el.style.height = `${target}px`;
    const done = () => {
      el.style.transition = '';
      el.style.height = '';
      el.removeEventListener('transitionend', done);
    };
    el.addEventListener('transitionend', done);
  }, [section]);
  const toggle = (icon: IcoName, label: string, key: 'sound' | 'vibration' | 'analytics' | 'hints' | 'colorBlind' | 'largeText' | 'animate' | 'defaultTestMode' | 'appearOffline' | 'keepAwake') => (
    <label className="setting-row">
      <span className="setting-label"><Ico name={icon} size={18} />{t(label)}</span>
      <input type="checkbox" className="switch" checked={!!settings[key]} onChange={(e) => update({ [key]: e.target.checked } as Partial<Settings>)} />
    </label>
  );
  const NAV = [
    { id: 'gameplay', label: 'Gameplay', icon: 'gamepad' as IcoName },
    { id: 'appearance', label: 'Appearance', icon: 'palette' as IcoName },
    { id: 'access', label: 'Accessibility', icon: 'access' as IcoName },
    { id: 'privacy', label: 'Privacy', icon: 'shield' as IcoName },
    { id: 'layout', label: 'Game layout', icon: 'layout' as IcoName },
  ];
  return (
    <main className={`screen settings-page${popup ? ' is-popup' : ''}`} role={popup ? 'dialog' : undefined} aria-modal={popup ? true : undefined} aria-label={popup ? t('Settings') : undefined}>
      <div className="settings-card" ref={cardRef}>
      <header className="settings-head">
        <h1>{t('Settings')}</h1>
        <p className="muted small">{t('Changes show as a preview. Press Save to keep them on this device.')}</p>
      </header>
      <div className="settings-body">
        <div className="settings-pane" key={section}>
        {section === 'appearance' && <section id="set-appearance" className="settings-group" aria-labelledby="g-appearance">
          <h2 id="g-appearance">{t('Appearance')}</h2>
          <Collapse level={3} title={t('Language')} icon="chat" defaultOpen>
          <fieldset className="theme-picker language-picker">
            <legend>{t('Language')}</legend>
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                lang={l.code}
                className={`theme-chip${settings.language === l.code ? ' is-on' : ''}`}
                aria-pressed={settings.language === l.code}
                onClick={() => update({ language: l.code })}
              >
                {l.label}
              </button>
            ))}
          </fieldset>
          </Collapse>
          {siteTheme && <p className="settings-hint doom-locked">{t('The game is wearing a theme chosen by the admin, so your colour palette is paused. It comes back when the theme is switched off.')}</p>}
          <Collapse level={3} title={t('Colour palette')} icon="palette">
          <fieldset className="theme-picker palette-picker">
            <legend>{t('Colour palette')}</legend>
            {PALETTES.map((pl) => (
              <button
                key={pl.name}
                type="button"
                className={`theme-chip${settings.palette === pl.name ? ' is-on' : ''}`}
                aria-pressed={settings.palette === pl.name}
                onClick={() => update({ palette: pl.name })}
              >
                <span className="theme-swatch" aria-hidden="true" style={{ background: pl.swatch }} />
                {t(pl.label)}
              </button>
            ))}
          </fieldset>
          </Collapse>
          {isAdmin && <Collapse level={3} title={t('Custom themes (admin)')} icon="shield"><ThemesAdmin /></Collapse>}
        </section>}

        {section === 'gameplay' && <section id="set-gameplay" className="settings-group" aria-labelledby="g-gameplay">
          <h2 id="g-gameplay">{t('Gameplay')}</h2>
          <Collapse level={3} title={t('Sound and feedback')} icon="volume" defaultOpen>
            {toggle('volume', 'Game sounds', 'sound')}
            {toggle('vibrate', 'Vibration on phones', 'vibration')}
            {toggle('eye', 'Keep the screen on during a game', 'keepAwake')}
          </Collapse>
          <Collapse level={3} title={t('Play')} icon="gamepad">
            {toggle('bulb', 'Hint button', 'hints')}
            {toggle('move', 'Animate coin moves', 'animate')}
            <label className="setting-row">
              <span className="setting-label"><Ico name="timer" size={18} />{t('Move timer')}</span>
              <select value={settings.moveTimer} onChange={(e) => update({ moveTimer: Number(e.target.value) })} aria-label={t('Move timer')}>
                <option value={0}>{t('Off')}</option>
                <option value={20}>{t('20 seconds')}</option>
                <option value={30}>{t('30 seconds')}</option>
                <option value={45}>{t('45 seconds')}</option>
              </select>
            </label>
          </Collapse>
          {isAdmin && (
            <Collapse level={3} title={t('Admin and developer tools')} icon="flask">
              {isAdmin && toggle('flask', 'Test mode on by default', 'defaultTestMode')}
              {devItems}
            </Collapse>
          )}
        </section>}

        {section === 'access' && <section id="set-access" className="settings-group" aria-labelledby="g-access">
          <h2 id="g-access">{t('Accessibility')}</h2>
          {toggle('eye', 'Colour-blind friendly colours', 'colorBlind')}
          {toggle('type', 'Larger text', 'largeText')}
        </section>}

        {section === 'privacy' && <section id="set-privacy" className="settings-group" aria-labelledby="g-privacy">
          <h2 id="g-privacy">{t('Privacy')}</h2>
          {toggle('shield', 'Share anonymous usage (no names or chat)', 'analytics')}
          {toggle('users', 'Appear offline to friends', 'appearOffline')}
        </section>}

        {section === 'layout' && <div id="set-layout" className="settings-group">
          <LayoutSettings choice={layoutDraft} onChoice={setLayoutDraft} />
        </div>}
        </div>
        <div className="settings-savebar">
          <span className="settings-unsaved" role="status">{dirty ? t('Not saved yet') : ''}</span>
          <button type="button" className="btn-primary settings-save" disabled={!dirty} onClick={save}><Ico name="check" size={18} />{t('Save')}</button>
        </div>
      </div>
      <div className="settings-dock">
      <div className="button-row settings-actions">
        <button type="button" className="icon-only" aria-label={popup ? t('Close') : t('Back')} title={popup ? t('Close') : t('Back')} onClick={onBack}><Ico name={popup ? 'x' : 'back'} size={18} /></button>
      </div>
      <nav className="settings-nav" aria-label={t('Settings sections')} style={{ '--i': NAV.findIndex((n) => n.id === section), '--n': NAV.length } as React.CSSProperties}>
        {NAV.map((n) => (
          <button key={n.id} type="button" className={section === n.id ? 'is-on' : ''} aria-current={section === n.id ? 'true' : undefined} aria-label={t(n.label)} title={t(n.label)} onClick={() => go(n.id)}>
            <Ico name={n.icon} size={18} />
            <span className="tab-label">{t(n.label)}</span>
          </button>
        ))}
      </nav>
      </div>
      </div>
    </main>
  );
}

/** Settings: which game layout each kind of device uses. The game screen is the only one that can be customised. */
function LayoutSettings({ choice, onChoice }: { choice: LayoutChoice | null; onChoice: (c: LayoutChoice | null) => void }) {
  const [, bump] = useState(0);
  useLayoutSync(() => bump((n) => n + 1));
  // Follow the window: turning the device or resizing it changes which layout is shown.
  useEffect(() => {
    const on = () => bump((n) => n + 1);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const here = currentDevice();
  return (
    <section aria-labelledby="layout-settings">
      <h2 id="layout-settings">{t('Game layout')}</h2>
      <div className="layout-list">
        {DEVICES.filter((d) => d.id === here).map((d) => (
          <div key={d.id} className={`layout-device${d.id === here ? ' is-here' : ''}`}>
            <span className="layout-device-icon"><Ico name={d.id === 'phone' ? 'phone' : d.id === 'tablet' ? 'tablet' : 'monitor'} size={20} /></span>
            <span className="layout-device-name">
              {t(d.label)}
              {d.id === here && <small>{t('this device')}</small>}
            </span>
            <select
              aria-label={t(d.label)}
              value={choice ?? loadChoice(d.id)}
              onChange={(e) => onChoice(e.target.value as LayoutChoice)}
            >
              {LAYOUT_CHOICES.filter((c) => c.id !== 'custom' || isCustomised(loadLayout(d.id))).map((c) => (
                <option key={c.id} value={c.id}>{t(c.label)}</option>
              ))}
            </select>
            <button type="button" className="icon-only is-danger" aria-label={t('Delete my layout')} title={t('Delete my layout')} disabled={!isCustomised(loadLayout(d.id))} onClick={() => { saveLayout(d.id, EMPTY_LAYOUT); if ((choice ?? loadChoice(d.id)) === 'custom') { saveChoice(d.id, 'classic'); onChoice(null); } bump((n) => n + 1); }}><Ico name="trash" /></button>
          </div>
        ))}
      </div>
      <p className="layout-hint"><Ico name="bulb" size={14} />{t('Make your own in a game: Menu, then Customize layout.')}</p>
    </section>
  );
}
