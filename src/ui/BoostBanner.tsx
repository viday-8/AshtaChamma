import { useEffect, useState } from 'react';
import { loadXpBoost, useXpBoost } from '../net/xpBoost';
import { dismissBroadcast, isDismissed, loadBroadcast, useBroadcast } from '../net/broadcast';
import { t } from '../i18n';

/** On Home, while the admin's double-XP boost is on: a small banner with the time left. */
export function BoostBanner() {
  const boost = useXpBoost();
  useEffect(() => { void loadXpBoost(); }, []);
  if (boost.multiplier <= 1) return null;
  const hours = Math.max(1, Math.ceil((boost.until - Date.now()) / 3_600_000));
  return (
    <p className="boost-banner" role="status">
      <b>⚡ {t('Double XP is on!')}</b> <span>{t('Every XP you earn counts twice. Ends in {h} h.', { h: hours })}</span>
    </p>
  );
}

/** On Home: the admin's announcement, until it runs out or the player closes it. */
export function BroadcastBanner() {
  const msg = useBroadcast();
  const [closed, setClosed] = useState<string | null>(null);
  useEffect(() => { void loadBroadcast(); }, []);
  if (!msg || closed === msg.id || isDismissed(msg.id)) return null;
  return (
    <p className="broadcast-banner" role="status">
      <span aria-hidden="true">📣</span> <span className="broadcast-text">{msg.text}</span>
      <button type="button" aria-label={t('Dismiss')} onClick={() => { dismissBroadcast(msg.id); setClosed(msg.id); }}>×</button>
    </p>
  );
}
