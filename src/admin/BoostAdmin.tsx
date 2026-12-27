import { useEffect, useState } from 'react';
import { adminFetch } from './session';
import { loadXpBoost, setXpBoost, useXpBoost, type XpBoost } from '../net/xpBoost';
import { loadBroadcast, setBroadcast, useBroadcast, type Broadcast } from '../net/broadcast';
import { t } from '../i18n';

const CHOICES = [24, 48, 72];

/** Admin: switch a double-XP boost on for a day, two or three days, or off. Everyone sees a banner on Home while it is on. */
export function BoostAdmin() {
  const boost = useXpBoost();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void loadXpBoost(true); }, []);

  const set = async (hours: number) => {
    setBusy(true);
    setError(null);
    const r = await adminFetch<XpBoost>('/api/admin/boost', { body: { hours } });
    setBusy(false);
    if (r.ok) setXpBoost(r.data);
    else setError(t('Could not change the boost.'));
  };
  const left = Math.max(0, boost.until - Date.now());
  const hoursLeft = Math.ceil(left / 3_600_000);
  return (
    <section className="adm-card boost-admin" aria-label={t('Double XP')}>
      <h3>{t('Double XP')}</h3>
      <p className="muted">
        {boost.multiplier > 1 ? t('On: every XP earned counts double. About {h} h left.', { h: hoursLeft }) : t('Off. Switch it on for a weekend or a special day: everyone sees a banner on Home.')}
      </p>
      <div className="boost-admin-actions">
        {CHOICES.map((h) => (
          <button key={h} type="button" disabled={busy} onClick={() => void set(h)}>{t('On for {h} h', { h })}</button>
        ))}
        {boost.multiplier > 1 && <button type="button" className="danger" disabled={busy} onClick={() => void set(0)}>{t('Switch off')}</button>}
      </div>
      {error && <p role="alert" className="error-text">{error}</p>}
    </section>
  );
}

const HOURS = [1, 6, 24, 72];

/** Admin: one announcement for everyone (a banner on Home, and a System line when an online game starts). */
export function BroadcastAdmin() {
  const live = useBroadcast();
  const [text, setText] = useState('');
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void loadBroadcast(true); }, []);

  const send = async (clear: boolean) => {
    setBusy(true);
    setError(null);
    const r = await adminFetch<Broadcast | null>('/api/admin/broadcast', { body: clear ? { text: '', hours: 0 } : { text, hours } });
    setBusy(false);
    if (!r.ok) { setError(t('Could not send the message.')); return; }
    setBroadcast(r.data);
    if (!clear) setText('');
  };
  return (
    <section className="adm-card boost-admin" aria-label={t('Announcement')}>
      <h3>{t('Announcement')}</h3>
      <p className="muted">{live ? t('Showing now: {text}', { text: live.text }) : t('Nothing showing. One short message for everyone: a banner on Home, and a System line when an online game starts.')}</p>
      <input className="online-name-input" value={text} maxLength={140} placeholder={t('Write the message (up to 140 letters)')} aria-label={t('Message')} onChange={(e) => setText(e.target.value)} />
      <div className="boost-admin-actions">
        <select aria-label={t('How long')} value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          {HOURS.map((h) => <option key={h} value={h}>{t('For {h} h', { h })}</option>)}
        </select>
        <button type="button" disabled={busy || !text.trim()} onClick={() => void send(false)}>{t('Send')}</button>
        {live && <button type="button" className="danger" disabled={busy} onClick={() => void send(true)}>{t('Clear')}</button>}
      </div>
      {error && <p role="alert" className="error-text">{error}</p>}
    </section>
  );
}
