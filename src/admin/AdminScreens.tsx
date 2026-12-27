import { useCallback, useEffect, useState } from 'react';
import type { ItemStatus, PlayerDetail, PlayerSummary, Reporter, StoredReport, StoredSuggestion, Summary } from '../net/telemetryTypes';
import { dayText, windowFor, type Preset } from './dateRange';
import type { HistoryItem } from '../net/accountTypes';
import { formatClock } from '../game/gameClock';
import { adminFetch, useAdminSession } from './session';
import { BarChart, CHART_COLORS, Donut, HBars, LineChart } from './charts';
import { reportToMarkdown } from './reportMarkdown';
import { t } from '../i18n';
import { xpIntoLevel, xpLevelSize } from '../game/xp';
import { BoostAdmin, BroadcastAdmin } from './BoostAdmin';
import { Ico } from '../ui/Ico';

/* ───────── The analytics dashboard ───────── */

type Tab = 'overview' | 'players' | 'errors' | 'reports' | 'suggestions';
const PRESETS: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '24h', label: 'Last 24 hours' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'custom', label: 'Pick dates' },
];
const REFRESH_MS = 30_000;
/** How finely the graphs are drawn. "Auto" lets the server choose; the rest are minutes per point. */
const STEPS: { id: number; label: string }[] = [
  { id: 0, label: 'Auto' },
  { id: 1, label: '1 min' },
  { id: 5, label: '5 min' },
  { id: 15, label: '15 min' },
  { id: 60, label: 'Hour' },
  { id: 1440, label: 'Day' },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** A step as "14:05" (with the date when the window is longer than a day), "14:00" for hours, or a day as "6/12". */
function timeLabel(ts: number, bucketMs: number, withDate: boolean): string {
  const d = new Date(ts);
  const day = `${d.getDate()}/${d.getMonth() + 1}`;
  if (bucketMs >= 24 * 3_600_000) return day;
  const clock = bucketMs < 3_600_000 ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : `${pad2(d.getHours())}:00`;
  return withDate ? `${day} ${clock}` : clock;
}

function stepName(bucketMs: number): string {
  if (bucketMs >= 24 * 3_600_000) return t('day by day');
  if (bucketMs >= 3_600_000) return bucketMs === 3_600_000 ? t('hour by hour') : t('{n} hours at a time', { n: bucketMs / 3_600_000 });
  return bucketMs === 60_000 ? t('minute by minute') : t('{n} minutes at a time', { n: bucketMs / 60_000 });
}

function entries(map: Record<string, number>): { label: string; value: number }[] {
  return Object.entries(map)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

/** 65 seconds is "1m 05s"; 3725 is "1h 02m". */
function duration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}m ${String(seconds % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

function Kpi({ label, value, hint, tone, onClick }: { label: string; value: string | number; hint?: string; tone?: 'warn'; onClick?: () => void }) {
  if (onClick) {
    return (
      <button type="button" className={`adm-kpi is-link${tone === 'warn' ? ' is-warn' : ''}`} onClick={onClick}>
        <span className="adm-kpi-label">{label} ›</span>
        <b>{value}</b>
        {hint && <small>{hint}</small>}
      </button>
    );
  }
  return (
    <div className={`adm-kpi${tone === 'warn' ? ' is-warn' : ''}`}>
      <span className="adm-kpi-label">{label}</span>
      <b>{value}</b>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function Card({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`adm-card${wide ? ' is-wide' : ''}`}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function AdminDashboard({ onBack }: { onBack: () => void }) {
  const admin = useAdminSession();
  const [tab, setTab] = useState<Tab>('overview');
  const [preset, setPreset] = useState<Preset>('7d');
  const [step, setStep] = useState(0);
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [reports, setReports] = useState<StoredReport[]>([]);
  const [suggestions, setSuggestions] = useState<StoredSuggestion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    const [s, r, g, pl] = await Promise.all([
      adminFetch<Summary>('/api/admin/summary', { body: { ...(windowFor(preset, custom, Date.now()) ?? windowFor('7d', custom, Date.now())), tz: new Date().getTimezoneOffset(), ...(step ? { bucket: step } : {}) } }),
      adminFetch<StoredReport[]>('/api/admin/reports'),
      adminFetch<StoredSuggestion[]>('/api/admin/suggestions'),
      adminFetch<PlayerSummary[]>('/api/admin/players'),
    ]);
    if (pl.ok) setPlayers(pl.data);
    if (s.ok) setSummary(s.data);
    if (r.ok) setReports(r.data);
    if (g.ok) setSuggestions(g.data);
    const failed = [s, r, g].find((x) => !x.ok);
    setError(failed && !failed.ok ? failed.error : null);
    if (s.ok) setLoadedAt(Date.now());
  }, [preset, custom, step]);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  // Logged out (the token ran out): go back to the login.
  useEffect(() => {
    if (!admin) onBack();
  }, [admin, onBack]);

  const setStatus = async (kind: 'report' | 'suggestion', id: number, status: ItemStatus) => {
    const res = await adminFetch<{ ok: boolean }>('/api/admin/status', { body: { kind, id, status } });
    if (res.ok) void load();
  };

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'players', label: 'Players', badge: undefined },
    { id: 'errors', label: 'Errors', badge: summary?.totals.errors },
    { id: 'reports', label: 'Reports', badge: summary?.counts.reportsNew },
    { id: 'suggestions', label: 'Suggestions', badge: summary?.counts.suggestionsNew },
  ];

  return (
    <main className="adm" aria-labelledby="adm-title">
      <header className="adm-head">
        <button type="button" className="online-back" onClick={onBack} aria-label={t('Back')}>
          <Ico name="back" size={18} />
        </button>
        <h1 id="adm-title">{t('Analytics')}</h1>
        <span className="adm-live" title={t('Players in a game right now')}>
          <i /> {summary?.live ? t('{n} playing now', { n: summary.live.total }) : t('Live count unavailable')}
        </span>
      </header>

      <div className="adm-bar">
        <div className="adm-tabs" role="tablist">
          {tabs.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className={tab === x.id ? 'is-on' : ''} onClick={() => setTab(x.id)}>
              {t(x.label)}
              {x.badge ? <em>{x.badge}</em> : null}
            </button>
          ))}
        </div>
        <div className="adm-ranges" role="group" aria-label={t('Time range')}>
          {PRESETS.map((r) => (
            <button key={r.id} type="button" aria-pressed={preset === r.id} className={preset === r.id ? 'is-on' : ''} onClick={() => setPreset(r.id)}>
              {t(r.label)}
            </button>
          ))}
          <button type="button" className="adm-refresh" onClick={() => void load()} aria-label={t('Refresh')} title={loadedAt ? new Date(loadedAt).toLocaleTimeString() : ''}>
            ↻
          </button>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="adm-filter adm-steps" role="group" aria-label={t('Graph detail')}>
          <span className="muted small">{t('Graph detail')}</span>
          {STEPS.map((x) => (
            <button key={x.id} type="button" className={step === x.id ? 'is-on' : ''} aria-pressed={step === x.id} onClick={() => setStep(x.id)}>
              {t(x.label)}
            </button>
          ))}
        </div>
      )}
      {preset === 'custom' && (
        <div className="adm-dates">
          <label>
            {t('From')}
            <input type="date" value={custom.from} max={dayText(Date.now())} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
          </label>
          <label>
            {t('To')}
            <input type="date" value={custom.to} min={custom.from || undefined} max={dayText(Date.now())} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
          </label>
          <small className="muted">{custom.from ? t('Leave "To" empty to see just one day.') : t('Choose a date to see that day, or a From and To for a span of days.')}</small>
        </div>
      )}
      {summary && (
        <p className="adm-window muted small">
          {new Date(summary.from).toLocaleString()} → {new Date(summary.to).toLocaleString()} · {stepName(summary.bucketMs)}
        </p>
      )}

      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
      {!summary && !error && <p className="muted">{t('Loading…')}</p>}

      {summary && tab === 'overview' && <Overview summary={summary} onPlayers={() => setTab('players')} />}
      {tab === 'players' && <Players players={players} guests={summary?.guests.total ?? null} />}
      {summary && tab === 'errors' && <Errors summary={summary} />}
      {tab === 'reports' && <Reports reports={reports} onStatus={(id, s) => void setStatus('report', id, s)} />}
      {tab === 'suggestions' && <Suggestions items={suggestions} onStatus={(id, s) => void setStatus('suggestion', id, s)} />}
    </main>
  );
}

function Overview({ summary, onPlayers }: { summary: Summary; onPlayers: () => void }) {
  const withDate = summary.to - summary.from > 26 * 3_600_000;
  const labels = summary.series.map((b) => timeLabel(b.t, summary.bucketMs, withDate));
  const busiest = summary.hours.indexOf(Math.max(...summary.hours));
  const finishedRate = summary.totals.games ? Math.round((summary.totals.gamesFinished / summary.totals.games) * 100) : null;
  return (
    <>
      <BoostAdmin />
      <BroadcastAdmin />
      <div className="adm-kpis">
        <Kpi
          label={t('Registered players')}
          value={summary.registered.total}
          hint={t('{g} Google · {u} username · {n} new', { g: summary.registered.google, u: summary.registered.username, n: summary.registered.newInRange })}
          onClick={onPlayers}
        />
        <Kpi label={t('Guests')} value={summary.guests.total} hint={t('{n} active in this range', { n: summary.guests.inRange })} />
        <Kpi label={t('Time played')} value={duration(summary.totals.playSeconds)} hint={t('all players, in this range')} />
        <Kpi label={t('Avg game time')} value={summary.avgSecondsPerGame === null ? '—' : formatClock(summary.avgSecondsPerGame * 1000)} />
        <Kpi label={t('People')} value={summary.totals.visitors} hint={t('unique devices · {a} new · {b} returning', { a: summary.totals.newVisitors, b: summary.totals.returningVisitors })} />
        <Kpi label={t('Visits')} value={summary.totals.sessions} hint={t('each opened tab counts once')} />
        <Kpi label={t('Games started')} value={summary.totals.games} hint={finishedRate === null ? undefined : t('{n}% finished', { n: finishedRate })} />
        <Kpi label={t('Avg turns per game')} value={summary.avgTurnsPerGame ?? '—'} />
        <Kpi label={t('Errors')} value={summary.totals.errors} tone={summary.totals.errors > 0 ? 'warn' : undefined} />
        <Kpi label={t('Busiest hour')} value={summary.hours.some((h) => h > 0) ? `${pad2(busiest)}:00` : '—'} hint={t('your local time')} />
      </div>

      <Card title={t('Visits, games and errors over time')} wide>
        <LineChart
          labels={labels}
          series={[
            { name: t('Visits'), color: CHART_COLORS[0], values: summary.series.map((b) => b.sessions) },
            { name: t('Games'), color: CHART_COLORS[2], values: summary.series.map((b) => b.games) },
            { name: t('Errors'), color: CHART_COLORS[3], values: summary.series.map((b) => b.errors) },
          ]}
        />
        <p className="adm-legend">
          <span><i style={{ background: CHART_COLORS[0] }} /> {t('Visits')}</span>
          <span><i style={{ background: CHART_COLORS[2] }} /> {t('Games')}</span>
          <span><i style={{ background: CHART_COLORS[3] }} /> {t('Errors')}</span>
        </p>
      </Card>

      <Card title={t('Time spent playing')} wide>
        <LineChart
          labels={labels}
          series={[{ name: t('Minutes played'), color: CHART_COLORS[1], values: summary.series.map((b) => Math.round((b.playSeconds / 60) * 10) / 10) }]}
        />
        <p className="muted small">{t('Minutes of play in each step, from everyone. Pick a finer step above to see the ups and downs.')}</p>
      </Card>

      <Card title={t('When people arrive (by hour of the day)')} wide>
        <BarChart labels={summary.hours.map((_, h) => `${pad2(h)}h`)} values={summary.hours} unit={t('visits')} />
      </Card>

      <div className="adm-grid2">
        <Card title={t('Game modes')}>
          <Donut data={entries(summary.byMode)} />
        </Card>
        <Card title={t('Devices')}>
          <Donut data={entries(summary.byDevice)} />
        </Card>
        <Card title={t('Languages')}>
          <HBars data={entries(summary.byLanguage)} color={CHART_COLORS[4]} />
        </Card>
        <Card title={t('Screens opened')}>
          <HBars data={entries(summary.byScreen).slice(0, 8)} color={CHART_COLORS[1]} />
        </Card>
      </div>

      {summary.live && (
        <Card title={t('Playing right now')}>
          <HBars
            data={[
              { label: t('Pass and play'), value: summary.live.local },
              { label: t('Team Up (one device)'), value: summary.live.teamLocal },
              { label: t('Online'), value: summary.live.online },
              { label: t('Team Up online'), value: summary.live.teamOnline },
            ]}
            color={CHART_COLORS[2]}
          />
        </Card>
      )}
    </>
  );
}

function Errors({ summary }: { summary: Summary }) {
  return (
    <Card title={t('Errors, most common first')} wide>
      {summary.topErrors.length === 0 ? (
        <p className="muted">{t('No errors in this time range. 🎉')}</p>
      ) : (
        <ul className="adm-errors">
          {summary.topErrors.map((e) => (
            <li key={e.message}>
              <b>{e.count}×</b>
              <span>
                <code>{e.message}</code>
                <small>{t('last seen {when}', { when: new Date(e.last).toLocaleString() })}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const STATUS_LABEL: Record<ItemStatus, string> = { new: 'New', seen: 'Seen', done: 'Done' };

function StatusButtons({ status, onStatus }: { status: ItemStatus; onStatus: (s: ItemStatus) => void }) {
  return (
    <span className="adm-status" role="group" aria-label={t('Status')}>
      {(['new', 'seen', 'done'] as const).map((s) => (
        <button key={s} type="button" className={status === s ? 'is-on' : ''} aria-pressed={status === s} onClick={() => onStatus(s)}>
          {t(STATUS_LABEL[s])}
        </button>
      ))}
    </span>
  );
}

function Reports({ reports, onStatus }: { reports: StoredReport[]; onStatus: (id: number, s: ItemStatus) => void }) {
  const [filter, setFilter] = useState<ItemStatus | 'all'>('all');
  const [openId, setOpenId] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const shown = reports.filter((r) => filter === 'all' || r.status === filter);
  const copy = async (r: StoredReport) => {
    try {
      await navigator.clipboard.writeText(reportToMarkdown(r));
      setCopied(r.id);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied(null);
    }
  };
  return (
    <Card title={t('Bug reports')} wide>
      <div className="adm-filter" role="group" aria-label={t('Show')}>
        {(['all', 'new', 'seen', 'done'] as const).map((f) => (
          <button key={f} type="button" className={filter === f ? 'is-on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'all' ? t('All') : t(STATUS_LABEL[f])} ({f === 'all' ? reports.length : reports.filter((r) => r.status === f).length})
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="muted">{t('No reports here.')}</p>}
      <ul className="adm-items">
        {shown.map((r) => (
          <li key={r.id} className={`adm-item status-${r.status}`}>
            <button type="button" className="adm-item-head" aria-expanded={openId === r.id} onClick={() => setOpenId(openId === r.id ? null : r.id)}>
              <span className="adm-item-title">#{r.id} · {r.issue.slice(0, 90)}{r.issue.length > 90 ? '…' : ''}</span>
              <small>
                <ByTag by={r.by} /> · {new Date(r.ts).toLocaleString()} · {String(r.env.screen ?? '')} · {String(r.env.device ?? '')} · {r.steps.length} {t('steps')}
              </small>
            </button>
            {openId === r.id && (
              <div className="adm-item-body">
                <p className="adm-issue">{r.issue}</p>
                <div className="adm-item-actions">
                  <StatusButtons status={r.status} onStatus={(s) => onStatus(r.id, s)} />
                  <button type="button" className="btn-primary" onClick={() => void copy(r)}>
                    {copied === r.id ? t('Copied') : t('Copy for fixing')}
                  </button>
                </div>
                <h3>{t('What happened, step by step')}</h3>
                <ol className="adm-steps">
                  {r.steps.map((s) => (
                    <li key={s.n} className={`kind-${s.kind}`}>
                      <span className="adm-step-time">{s.clock ? `${s.clock} ` : ''}+{(s.at / 1000).toFixed(1)}s</span>
                      <span className="adm-step-kind">{s.kind}</span>
                      <span>
                        {s.text}
                        {s.detail && <small>{s.detail}</small>}
                      </span>
                    </li>
                  ))}
                </ol>
                {r.snapshot && (
                  <details>
                    <summary>{t('Game state')}</summary>
                    <pre className="adm-pre">{r.snapshot}</pre>
                  </details>
                )}
                <details>
                  <summary>{t('Device')}</summary>
                  <dl className="adm-env">
                    {Object.entries(r.env).map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const CATEGORY_LABELS: Record<string, string> = { gameplay: 'Gameplay', design: 'Look and feel', 'new-feature': 'New feature', other: 'Something else' };

function Suggestions({ items, onStatus }: { items: StoredSuggestion[]; onStatus: (id: number, s: ItemStatus) => void }) {
  const [filter, setFilter] = useState<string>('all');
  const cats = Array.from(new Set(items.map((s) => s.category)));
  const shown = items.filter((s) => filter === 'all' || s.category === filter);
  return (
    <Card title={t('Suggestions from players')} wide>
      <div className="adm-filter" role="group" aria-label={t('Show')}>
        <button type="button" className={filter === 'all' ? 'is-on' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          {t('All')} ({items.length})
        </button>
        {cats.map((c) => (
          <button key={c} type="button" className={filter === c ? 'is-on' : ''} aria-pressed={filter === c} onClick={() => setFilter(c)}>
            {t(CATEGORY_LABELS[c] ?? c)} ({items.filter((s) => s.category === c).length})
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="muted">{t('No suggestions here.')}</p>}
      <ul className="adm-items">
        {shown.map((s) => (
          <li key={s.id} className={`adm-item status-${s.status}`}>
            <div className="adm-item-body is-open">
              <p className="adm-issue">{s.text}</p>
              <div className="adm-item-actions">
                <small>
                  <ByTag by={s.by} /> · {new Date(s.ts).toLocaleString()} · {t(CATEGORY_LABELS[s.category] ?? s.category)}
                </small>
                <StatusButtons status={s.status} onStatus={(st) => onStatus(s.id, st)} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ───────── Players: who registered, how much they played, and each player's game history ───────── */

type PlayerSort = 'newest' | 'games' | 'time' | 'recent' | 'xp';

function PlayerHistory({ id }: { id: string }) {
  const [games, setGames] = useState<HistoryItem[] | null>(null);
  useEffect(() => {
    let alive = true;
    void adminFetch<HistoryItem[]>(`/api/admin/player-history?id=${encodeURIComponent(id)}`).then((r) => {
      if (alive) setGames(r.ok ? r.data : []);
    });
    return () => {
      alive = false;
    };
  }, [id]);
  if (games === null) return <p className="muted">{t('Loading…')}</p>;
  if (games.length === 0) return <p className="muted">{t('No finished games yet.')}</p>;
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            <th>{t('Finished')}</th>
            <th>{t('Time')}</th>
            <th>{t('Winner')}</th>
            <th>{t('Players')}</th>
            <th>{t('Kills')}</th>
            <th>{t('Turns')}</th>
          </tr>
        </thead>
        <tbody>
          {games.map((g) => (
            <tr key={g.id}>
              <td>{new Date(g.finishedAt).toLocaleString()}</td>
              <td>{g.seconds === undefined ? '—' : formatClock(g.seconds * 1000)}</td>
              <td>{g.winnerName}</td>
              <td>{g.seatNames.join(', ')}</td>
              <td>{g.captures.join(', ')}</td>
              <td>{g.turns}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Who raised a report or suggestion: the name they signed in with, or a "Guest user" tag. */
function ByTag({ by }: { by?: Reporter }) {
  return by ? (
    <span className="adm-by is-user" title={by.id}>
      👤 {by.name}
    </span>
  ) : (
    <span className="adm-by is-guest">{t('Guest user')}</span>
  );
}

/** One signed-in player: the few numbers that matter, a small graph of their play, and what they reported. */
function PlayerDetailView({ id }: { id: string }) {
  const [d, setD] = useState<PlayerDetail | null | 'failed'>(null);
  useEffect(() => {
    let alive = true;
    void adminFetch<PlayerDetail>(`/api/admin/player?id=${encodeURIComponent(id)}&tz=${new Date().getTimezoneOffset()}`).then((r) => {
      if (alive) setD(r.ok ? r.data : 'failed');
    });
    return () => {
      alive = false;
    };
  }, [id]);
  if (d === null) return <p className="muted">{t('Loading…')}</p>;
  if (d === 'failed') return <p className="muted">{t('Could not load this player.')}</p>;
  // Older or partial answers from the server must not break the screen: fill in anything missing.
  const detail = { ...d, emails: d.emails ?? [], days: d.days ?? [], reports: d.reports ?? [], suggestions: d.suggestions ?? [] };
  return <PlayerDetailBody d={detail} id={id} />;
}

function PlayerDetailBody({ d, id }: { d: PlayerDetail; id: string }) {
  return (
    <>
      <div className="adm-kpis adm-kpis-small">
        <Kpi label={t('Time played')} value={duration(d.playSeconds)} />
        <Kpi label={t('Games started')} value={d.gamesStarted} hint={t('{n} finished', { n: d.gamesFinished })} />
        <Kpi label={t('Visits')} value={d.visits} hint={t('last 90 days')} />
        <Kpi label={t('Last seen')} value={d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleDateString() : '—'} />
      </div>
      <p className="muted small">
        {d.emails.length > 0 ? d.emails.join(' · ') : t('No email on this account')} · {t('joined {when}', { when: new Date(d.createdAt).toLocaleDateString() })}
      </p>
      <h3>{t('Minutes played, last 30 days')}</h3>
      <LineChart
        height={130}
        labels={d.days.map((x) => `${new Date(x.t).getDate()}/${new Date(x.t).getMonth() + 1}`)}
        series={[{ name: t('Minutes played'), color: CHART_COLORS[1], values: d.days.map((x) => Math.round((x.playSeconds / 60) * 10) / 10) }]}
      />
      <h3>{t('Bug reports ({n})', { n: d.reports.length })}</h3>
      {d.reports.length === 0 ? (
        <p className="muted small">{t('None.')}</p>
      ) : (
        <ul className="adm-mini">
          {d.reports.map((r) => (
            <li key={r.id}>
              <b>#{r.id}</b> {r.issue.slice(0, 140)}
              <small> · {new Date(r.ts).toLocaleString()} · {t(STATUS_LABEL[r.status])}</small>
            </li>
          ))}
        </ul>
      )}
      <h3>{t('Suggestions ({n})', { n: d.suggestions.length })}</h3>
      {d.suggestions.length === 0 ? (
        <p className="muted small">{t('None.')}</p>
      ) : (
        <ul className="adm-mini">
          {d.suggestions.map((x) => (
            <li key={x.id}>
              {x.text.slice(0, 200)}
              <small> · {new Date(x.ts).toLocaleString()} · {t(STATUS_LABEL[x.status])}</small>
            </li>
          ))}
        </ul>
      )}
      <h3>{t('Game history')}</h3>
      <PlayerHistory id={id} />
    </>
  );
}

function Players({ players, guests }: { players: PlayerSummary[]; guests: number | null }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<PlayerSort>('newest');
  const [openId, setOpenId] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const shown = players
    .filter((p) => !q || p.displayName.toLowerCase().includes(q) || p.loginName.toLowerCase().includes(q))
    .sort((a, b) =>
      sort === 'xp' ? b.xp - a.xp || b.level - a.level : sort === 'games' ? b.gamesPlayed - a.gamesPlayed : sort === 'time' ? b.playSeconds - a.playSeconds : sort === 'recent' ? (b.lastSeenAt ?? b.lastPlayedAt ?? 0) - (a.lastSeenAt ?? a.lastPlayedAt ?? 0) : b.createdAt - a.createdAt,
    );
  const totalGames = players.reduce((n, p) => n + p.gamesPlayed, 0);
  const totalSeconds = players.reduce((n, p) => n + p.playSeconds, 0);
  return (
    <>
    <Leaderboard players={players} />
    <Card title={t('Registered players')} wide>
      <p className="muted small">
        {t('{n} registered', { n: players.length })} · {t('{n} games played', { n: totalGames })} · {t('{time} played in total', { time: duration(totalSeconds) })}
        {guests !== null && <> · {t('{n} guests', { n: guests })}</>}
      </p>
      <div className="adm-bar">
        <input className="adm-search" type="search" aria-label={t('Search players')} placeholder={t('Search players')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="adm-filter" role="group" aria-label={t('Sort by')}>
          {([['newest', 'Newest'], ['xp', 'Top level'], ['games', 'Most games'], ['time', 'Most time'], ['recent', 'Played recently']] as const).map(([id, label]) => (
            <button key={id} type="button" className={sort === id ? 'is-on' : ''} aria-pressed={sort === id} onClick={() => setSort(id)}>
              {t(label)}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 && <p className="muted">{players.length === 0 ? t('Nobody has registered yet.') : t('No players match.')}</p>}
      <ul className="adm-items">
        {shown.map((p) => (
          <li key={p.id} className="adm-item status-seen">
            <button type="button" className="adm-item-head adm-player" aria-expanded={openId === p.id} onClick={() => setOpenId(openId === p.id ? null : p.id)}>
              <span className="adm-item-title">
                {p.displayName} <span className="level-badge">{t('Level {n}', { n: p.level })}</span> <small>{p.xp} XP · @{p.loginName} · {p.method === 'google' ? 'Google' : t('username')}</small>
              </span>
              <small>
                {p.emails?.[0] ?? t('no email')} · {t(p.gamesPlayed === 1 ? '{n} game' : '{n} games', { n: p.gamesPlayed })} · {duration(p.playSeconds)} · {t('joined {when}', { when: new Date(p.createdAt).toLocaleDateString() })}
                {p.lastSeenAt ? ` · ${t('last seen {when}', { when: new Date(p.lastSeenAt).toLocaleDateString() })}` : ''}
              </small>
            </button>
            {openId === p.id && (
              <div className="adm-item-body">
                <PlayerDetailView id={p.id} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
    </>
  );
}

/* ───────── Levels and top players ───────── */

/** Levels and XP of the signed-in players: who leads, who wins most, and how the players spread over the levels. */
export function Leaderboard({ players }: { players: PlayerSummary[] }) {
  const ranked = [...players].filter((p) => p.xp > 0).sort((a, b) => b.xp - a.xp || b.won - a.won);
  const top = ranked.slice(0, 10);
  const winners = [...players].filter((p) => p.won > 0).sort((a, b) => b.won - a.won || b.xp - a.xp).slice(0, 5);
  const totalXp = players.reduce((n, p) => n + p.xp, 0);
  const topLevel = players.reduce((m, p) => Math.max(m, p.level), 1);
  const avgLevel = players.length ? players.reduce((n, p) => n + p.level, 0) / players.length : 0;
  // How many players are on each level (levels past 10 are counted together).
  const CAP = Math.min(10, Math.max(5, topLevel));
  const counts = Array.from({ length: CAP }, (_, i) => players.filter((p) => (i + 1 === CAP ? p.level >= CAP : p.level === i + 1)).length);
  const labels = counts.map((_, i) => (i + 1 === CAP && topLevel > CAP ? `${CAP}+` : String(i + 1)));
  const leader = top[0];
  return (
    <Card title={t('Levels and top players')} wide>
      <div className="adm-kpis">
        <Kpi label={t('Leading player')} value={leader ? leader.displayName : '–'} hint={leader ? `${t('Level {n}', { n: leader.level })} · ${leader.xp} XP` : t('No XP earned yet')} />
        <Kpi label={t('Highest level')} value={topLevel} hint={t('one level per 50 XP')} />
        <Kpi label={t('Average level')} value={avgLevel.toFixed(1)} hint={t('{n} players', { n: players.length })} />
        <Kpi label={t('XP earned in total')} value={totalXp.toLocaleString()} hint={t('{n} players have XP', { n: ranked.length })} />
      </div>
      {ranked.length === 0 ? (
        <p className="muted">{t('Nobody has earned XP yet. XP comes from online games between signed-in players.')}</p>
      ) : (
        <div className="adm-lb-grid">
          <div>
            <h3>{t('Top players by XP')}</h3>
            <ol className="adm-lb">
              {top.map((p, i) => (
                <li key={p.id}>
                  <span className="adm-lb-rank">{i + 1}</span>
                  <span className="adm-lb-name"><span>{p.displayName}</span><small>@{p.loginName}</small></span>
                  <span className="level-badge">{t('Level {n}', { n: p.level })}</span>
                  <span className="adm-lb-bar" aria-hidden="true"><i style={{ width: `${(xpIntoLevel(p.xp) / xpLevelSize(p.xp)) * 100}%` }} /></span>
                  <b>{p.xp} XP</b>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h3>{t('Most online wins')}</h3>
            {winners.length === 0 ? <p className="muted small">{t('No wins yet.')}</p> : <HBars data={winners.map((p) => ({ label: p.displayName, value: p.won }))} color={CHART_COLORS[2]} />}
            <h3>{t('Players by level')}</h3>
            <BarChart labels={labels} values={counts} color={CHART_COLORS[0]} height={130} />
          </div>
        </div>
      )}
    </Card>
  );
}
