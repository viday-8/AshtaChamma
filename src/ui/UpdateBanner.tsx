import { useEffect, useState, useSyncExternalStore } from 'react';
import { gameActive } from './gameActive';
import { API_BASE } from '../net/apiBase';
import { t } from '../i18n';
import { Ico } from './Ico';
import { APP_VERSION } from '../version';

/** True when version `a` is newer than `b` ("0.10.0" > "0.9.2"). */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

const CHECK_EVERY_MS = 5 * 60 * 1000;

/**
 * Asks the server which version is deployed (on start, whenever the page comes back to the front, and every few minutes).
 * If it is newer than this page, a small bar asks the player to reload. Never blocks the game; a failed check is ignored.
 */
export function UpdateBanner() {
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/version`, { cache: 'no-store' });
        if (!res.ok) return;
        const body = (await res.json()) as { version?: unknown };
        if (alive && typeof body.version === 'string' && isNewer(body.version, APP_VERSION)) setLatest(body.version);
      } catch {
        /* offline or no server: nothing to say */
      }
    };
    void check();
    const onShow = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onShow);
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    return () => { alive = false; document.removeEventListener('visibilitychange', onShow); window.clearInterval(timer); };
  }, []);
  // Never in the middle of a game: it appears once the game is over or left.
  const playing = useSyncExternalStore(gameActive.subscribe, gameActive.snapshot, gameActive.snapshot);
  if (!latest || dismissed === latest || playing) return null;
  return (
    <div className="update-banner" role="status" aria-live="polite">
      <span className="update-icon" aria-hidden="true"><Ico name="reset" size={20} /></span>
      <span className="update-text">
        <strong>{t('Update available')}</strong>
        <small>{t('Version {v} is ready. Reload to get it.', { v: `V${latest}` })}</small>
      </span>
      <button type="button" className="update-reload" onClick={() => window.location.reload()}>{t('Reload')}</button>
      <button type="button" className="update-later" aria-label={t('Later')} title={t('Later')} onClick={() => setDismissed(latest)}>
        <Ico name="x" size={16} />
      </button>
    </div>
  );
}
