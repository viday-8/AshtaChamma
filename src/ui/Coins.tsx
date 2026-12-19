import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useCoins, shareGame, type ShareResult } from '../account/coins';
import { GUEST_COINS, INVITE_REWARD, WELCOME_COINS } from '../net/coins';
import { useOverlayRoot } from './overlayRoot';
import { Ico } from './Ico';
import { t } from '../i18n';

/** A small gold coin. */
export function CoinIcon({ size = 18 }: { size?: number }) {
  return (
    <svg className="coin-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10" fill="#e9b949" stroke="#a97d1f" strokeWidth="1.4" />
      <circle cx="12" cy="12" r="6.6" fill="none" stroke="#a97d1f" strokeWidth="1.2" />
      <path d="M12 8v8M9.6 10.2h3.4a1.5 1.5 0 0 1 0 3H10" fill="none" stroke="#7a5710" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** The coin balance as a button: tap it for what coins are and how to get more. */
export function CoinChip({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  const { balance, guest } = useCoins();
  return (
    <button type="button" className={`coin-chip ${className}`.trim()} onClick={onClick} aria-label={t('Coins: {n}. Tap for details.', { n: balance })}>
      <CoinIcon size={18} />
      <b>{balance.toLocaleString()}</b>
      {guest && <small>{t('guest')}</small>}
    </button>
  );
}

/** What coins are, the balance, and the way to earn more by sharing the game. */
export function CoinsDialog({ onClose, onSignIn }: { onClose: () => void; onSignIn?: () => void }) {
  const root = useOverlayRoot();
  const { balance, guest } = useCoins();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ShareResult | null>(null);

  const share = async () => {
    setBusy(true);
    setResult(await shareGame());
    setBusy(false);
  };

  return createPortal(
    <div className="overlay coins-overlay" onClick={onClose}>
      <div className="overlay-card coins-card" role="dialog" aria-modal="true" aria-labelledby="coins-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="panel-close" aria-label={t('Close')} title={t('Close')} onClick={onClose}><Ico name="x" size={18} /></button>
        <div className="coins-balance">
          <CoinIcon size={40} />
          <div>
            <h2 id="coins-title">{t('Your coins')}</h2>
            <p className="coins-number">{balance.toLocaleString()}</p>
          </div>
        </div>
        <ul className="coins-rules">
          <li>{t('Online games are played for coins. Every player puts in the same bet.')}</li>
          <li>{t('The first player to finish wins the pot. With 3 or 4 players the first two win (60% and 40%).')}</li>
          {guest ? (
            <li>{t('Guests get {n} coins every visit, and can play with other guests. Create an account for {m} coins that you keep.', { n: GUEST_COINS, m: WELCOME_COINS })}</li>
          ) : (
            <li>{t('Out of coins? Invite a friend: sharing the game earns you {n} coins.', { n: INVITE_REWARD })}</li>
          )}
          <li>{t('Coins are only for fun. They have no cash value.')}</li>
        </ul>
        {guest ? (
          onSignIn && (
            <button type="button" className="btn-primary" onClick={() => { onClose(); onSignIn(); }}>
              {t('Create an account: get {n} coins', { n: WELCOME_COINS })}
            </button>
          )
        ) : (
          <button type="button" className="btn-primary coins-share" onClick={() => void share()} disabled={busy}>
            <Ico name="share" size={18} /> {busy ? t('Sharing…') : t('Invite friends: +{n} coins', { n: INVITE_REWARD })}
          </button>
        )}
        {result && (
          <p role="status" className={`coins-result${result.ok && result.earned ? ' is-good' : ''}`}>
            {result.ok ? (result.earned ? t('+{n} coins added!', { n: INVITE_REWARD }) : t('Thanks for sharing!')) : t(result.error)}
          </p>
        )}
      </div>
    </div>,
    root,
  );
}

/** The crown beside the name of the player who finished first. */
export function NameCrown() {
  return (
    <svg className="name-crown" viewBox="0 0 64 44" width="18" height="13" role="img" aria-label={t('Finished first')}>
      <path d="M6 36 L2 12 L18 24 L32 4 L46 24 L62 12 L58 36 Z" fill="#f2c14e" stroke="#3a2a10" strokeWidth="3" strokeLinejoin="round" />
      <rect x="6" y="36" width="52" height="6" rx="2" fill="#f2c14e" stroke="#3a2a10" strokeWidth="3" />
    </svg>
  );
}

/** What is at stake in this room, shown while the game is on. */
export function PotBadge({ stake, pot, guestRoom }: { stake: number; pot: number; guestRoom: boolean }) {
  return (
    <span className="pot-badge" title={t('Bet {n} coins each', { n: stake })}>
      <CoinIcon size={16} />
      <b>{pot.toLocaleString()}</b>
      <small>{guestRoom ? t('guest pot') : t('pot')}</small>
    </span>
  );
}
