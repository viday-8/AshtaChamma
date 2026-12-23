import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { coinText } from '../account/coins';
import {
  REPORT_REASONS, blockPlayer, fetchProfile, reportPlayer, requestFriend, answerFriend, unblockPlayer,
  type ProfileCard, type ReportReason,
} from '../account/friends';
import { useOverlayRoot } from './overlayRoot';
import { CoinIcon } from './Coins';
import { Ico } from './Ico';
import { LevelBar } from './LevelBar';
import { t } from '../i18n';

/** The small card shown when a player taps an opponent's name: coins, games played, games won, and Add friend, Block, Report. */
export function PlayerCard({ username, roomId, onClose }: { username: string; roomId: string; onClose: () => void }) {
  const root = useOverlayRoot();
  const [card, setCard] = useState<ProfileCard | null | 'gone'>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [step, setStep] = useState<'card' | 'block' | 'report'>('card');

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
    <div className="overlay coins-overlay" onClick={onClose}>
      <div className="overlay-card coins-card player-card" role="dialog" aria-modal="true" aria-labelledby="pcard-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="panel-close" aria-label={t('Close')} title={t('Close')} onClick={onClose}><Ico name="x" size={18} /></button>
        {card === null && <p role="status">{t('Loading…')}</p>}
        {card === 'gone' && <p role="alert">{t('This player is not available.')}</p>}
        {card && card !== 'gone' && (
          <>
            <h2 id="pcard-title">{card.displayName} <small>@{card.username}</small></h2>
            <LevelBar xp={card.xp ?? 0} />
            <dl className="pcard-stats">
              <div><dt><CoinIcon size={16} /> {t('Coins')}</dt><dd>{coinText(card.coins)}</dd></div>
              <div><dt>{t('Games played')}</dt><dd>{card.played}</dd></div>
              <div><dt>{t('Games won')}</dt><dd>{card.won}</dd></div>
            </dl>

            {step === 'card' && (
              <div className="friend-actions pcard-actions">
                {!card.blocked && card.relation === 'none' && <button type="button" className="btn-primary" disabled={busy} onClick={() => void run(() => requestFriend(card.username), t('Request sent to {who}.', { who: card.username }))}>{t('Add friend')}</button>}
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
      </div>
    </div>,
    root,
  );
}
