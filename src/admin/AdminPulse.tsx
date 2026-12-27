import { useEffect, useRef, useState } from 'react';
import { adminFetch } from './session';
import { commentate, openingLines, type CommentaryLine, type PulseData } from './pulseCommentary';
import { Ico } from '../ui/Ico';
import { t } from '../i18n';

const POLL_MS = 10_000;
const MAX_LINES = 7;

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/**
 * For the admin only, on the home screen: an icon button in the top bar that opens this panel: who is on the site and in games right now, with a short running
 * commentary (like the live feed in a game) that says what just happened: a guest arrived, a game started, someone registered.
 */
export function AdminPulse() {
  const [data, setData] = useState<PulseData | null>(null);
  const [lines, setLines] = useState<CommentaryLine[]>([]);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  /** Lines that came in while the panel was closed. */
  const [unread, setUnread] = useState(0);
  const wrap = useRef<HTMLSpanElement>(null);
  const last = useRef<PulseData | null>(null);

  useEffect(() => {
    let stop = false;
    const look = async () => {
      if (document.hidden) return;
      const r = await adminFetch<PulseData>('/api/admin/pulse');
      if (stop) return;
      if (!r.ok) { setFailed(true); return; }
      setFailed(false);
      const prev = last.current;
      last.current = r.data;
      setData(r.data);
      const fresh = prev ? commentate(prev, r.data) : openingLines(r.data);
      if (fresh.length) {
        setLines((old) => [...old, ...fresh].slice(-MAX_LINES));
        if (prev) setUnread((n) => n + fresh.length);
      }
    };
    void look();
    const id = window.setInterval(() => void look(), POLL_MS);
    return () => { stop = true; window.clearInterval(id); };
  }, []);

  useEffect(() => { if (open) setUnread(0); }, [open, lines]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const p = data?.pulse;
  return (
    <span className="admin-pulse-wrap" ref={wrap}>
      <button type="button" className={`icon-round admin-pulse-btn${open ? ' is-open' : ''}`} aria-label={t('Live commentary (admin)')} title={t('Live now')} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="icon-svg"><Ico name="activity" size={20} /></span>
        {!open && unread > 0 && <i className="admin-pulse-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</i>}
      </button>
      {open && (
        <section className="admin-pulse" aria-label={t('Live commentary (admin)')}>
          <header className="admin-pulse-head">
            <span className="admin-pulse-title"><i className="admin-pulse-dot" aria-hidden="true" />{t('Live now')} <small>{t('admin only')}</small></span>
            <button type="button" className="admin-pulse-toggle" onClick={() => setOpen(false)}>{t('Close')}</button>
          </header>
          {p && (
            <ul className="admin-pulse-stats">
              <li><b>{p.visitors}</b><span>{t('On site')}</span></li>
              <li><b>{p.guests}</b><span>{t('Guests')}</span></li>
              <li><b>{p.signedIn}</b><span>{t('Signed in')}</span></li>
              <li><b>{p.inGame.total}</b><span>{t('In games')}</span></li>
              {data?.accounts && <li><b>{data.accounts.registered}</b><span>{t('Registered')}</span></li>}
              {data?.presence && <li><b>{data.presence.online + data.presence.teamOnline}</b><span>{t('Online play')}</span></li>}
            </ul>
          )}
          <ul className="admin-pulse-feed" aria-live="polite">
            {lines.length === 0 && <li className="is-empty">{failed ? t('Could not load the live numbers.') : t('Listening for what happens next…')}</li>}
            {lines.map((l) => (
              <li key={l.key} className={`tone-${l.tone}`}>
                <time>{clock(l.at)}</time>
                <span>{t(l.text, l.vars)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </span>
  );
}
