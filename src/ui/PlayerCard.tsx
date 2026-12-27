import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { coinText } from '../account/coins';
import {
  REPORT_REASONS, blockPlayer, fetchProfile, reportPlayer, requestFriend, answerFriend, unblockPlayer,
  type ProfileCard, type ReportReason,
} from '../account/friends';
import { useOverlayRoot } from './overlayRoot';
import { CoinIcon } from './Coins';
import { Ico } from './Ico';
import { levelOf } from '../game/xp';
import { t } from '../i18n';

/**
 * The small tooltip shown next to an opponent's name when it is tapped: level, coins, games, and Add friend, Block, Report.
 * It is not a pop-up: nothing is dimmed or blurred, the game stays visible and playable, and it closes when you tap elsewhere.
 */
export function PlayerCard({ username, roomId, anchor, onClose }: { username: string; roomId: string; anchor: DOMRect; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: -999, top: -999 });
  const root = useOverlayRoot();
  const [card, setCard] = useState<ProfileCard | null | 'gone'>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [step, setStep] = useState<'card' | 'block' | 'report'>('card');

  // Sit beside the name: below it when there is room, above it otherwise, and always inside the screen.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const gap = 8;
    const left = Math.min(Math.max(8, anchor.left + anchor.width / 2 - w / 2), window.innerWidth - w - 8);
    const below = anchor.bottom + gap;
    const top = below + h <= window.innerHeight - 8 ? below : Math.max(8, anchor.top - gap - h);
    setPos({ left, top });
  }, [anchor, card, step, note]);

  // Close on a tap anywhere else (the tap still reaches the game), or on Escape (phone browser bars resizing the screen must not close it).
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const load = async () => setCard((await fetchProfile(username)) ?? 'gone');
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const run = async (job: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) => {
    if (busy) return;
    setBusy(true);
    const r = await job();
    setBusy(false);
    setNote(r.ok ? done : t(r.error));
    if (r.ok) {
      setStep('card');
      await load();
    }
  };

  return createPortal(
    <div ref={box} className="player-pop" style={pos} role="dialog" aria-labelledby="pcard-title">
        <button type="button" className="pop-close" aria-label={t('Close')} title={t('Close')} onClick={onClose}><Ico name="x" size={16} /></button>
        {card === null && <p role="status">{t('Loading…')}</p>}
        {card === 'gone' && <p role="alert">{t('This player is not available.')}</p>}
        {card && card !== 'gone' && (
          <>
            <h2 id="pcard-title">{card.displayName} {!/^u_[a-f0-9]{24}$/.test(card.username) && <small>@{card.username}</small>}</h2>
            <p className="pcard-level"><span className="level-badge">{t('Level {n}', { n: levelOf(card.xp ?? 0) })}</span></p>
            <dl className="pcard-stats">
              <div><dt><CoinIcon size={16} /> {t('Coins')}</dt><dd>{coinText(card.coins)}</dd></div>
              <div><dt>{t('Games played')}</dt><dd>{card.played}</dd></div>
              <div><dt>{t('Games won')}</dt><dd>{card.won}</dd></div>
              <div><dt>{t('K/D')}</dt><dd>{(card.deaths ?? 0) === 0 ? (card.kills ?? 0).toFixed(2) : ((card.kills ?? 0) / (card.deaths ?? 1)).toFixed(2)}</dd></div>
            </dl>

            {step === 'card' && (
              <div className="friend-actions pcard-actions">
                {!card.blocked && card.relation === 'none' && !/^u_[a-f0-9]{24}$/.test(card.username) && <button type="button" className="btn-primary" disabled={busy} onClick={() => void run(() => requestFriend(card.username), t('Request sent to {who}.', { who: card.username }))}>{t('Add friend')}</button>}
                {!card.blocked && card.relation === 'received' && <button type="button" className="btn-primary" disabled={busy} onClick={() => void run(() => answerFriend(card.username, true), t('You and {who} are friends.', { who: card.username }))}>{t('Accept request')}</button>}
                {card.relation === 'sent' && <span className="friend-state">{t('Requested')}</span>}
                {card.relation === 'friend' && <span className="friend-state">{t('Friends')}</span>}
                {card.blocked
                  ? <button type="button" className="btn-small is-quiet" disabled={busy} onClick={() => void run(() => unblockPlayer(card.username), t('Unblocked {who}.', { who: card.username }))}>{t('Unblock')}</button>
                  : <button type="button" className="btn-small is-quiet" onClick={() => setStep('block')}>{t('Block')}</button>}
                <button type="button" className="btn-small is-quiet" onClick={() => setStep('report')}>{t('Report')}</button>
              </div>
            )}

            {step === 'block' && (
              <div className="friend-amount">
                <p className="friend-hint">{t('Blocking {who} ends your friendship and stops friend requests and coin gifts both ways. They are not told.', { who: card.username })}</p>
                <div className="friend-actions">
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => void run(() => blockPlayer(card.username), t('Blocked {who}.', { who: card.username }))}>{t('Block')}</button>
                  <button type="button" className="btn-small is-quiet" onClick={() => setStep('card')}>{t('Cancel')}</button>
                </div>
              </div>
            )}

            {step === 'report' && (
              <div className="friend-amount">
                <p className="friend-hint">{t('Why are you reporting {who}?', { who: card.username })}</p>
                <div className="friend-presets">
                  {REPORT_REASONS.map((r: ReportReason) => (
                    <button key={r} type="button" className="btn-small" disabled={busy} onClick={() => void run(() => reportPlayer(card.username, r, roomId), t('Thanks. We will look at your report.'))}>{t(r === 'cheating' ? 'Cheating' : r === 'abuse' ? 'Abuse' : r === 'spam' ? 'Spam' : 'Other')}</button>
                  ))}
                </div>
                <div className="friend-actions"><button type="button" className="btn-small is-quiet" onClick={() => setStep('card')}>{t('Cancel')}</button></div>
              </div>
            )}
          </>
        )}
        {note && <p role="status" className="coins-result is-good">{note}</p>}
    </div>,
    root,
  );
}
