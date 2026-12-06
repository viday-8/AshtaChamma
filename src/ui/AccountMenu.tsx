import { useEffect, useRef, useState } from 'react';
import { Avatar } from '../account/AccountScreens';
import { useAccount } from '../account/account';
import { signOut, useSession } from '../admin/session';
import { t } from '../i18n';
import { goTo } from './appNav';
import { openFeedback } from './FeedbackDialog';

/**
 * The person icon (or the signed-in player's own picture) with Sign in / Profile / Analytics / Log out,
 * and Report a problem and Suggest an idea.
 */
export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const session = useSession();
  const account = useAccount();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  const isAdmin = session ? session.role !== 'user' : false;
  return (
    <div className="home-menu-wrap account-wrap" ref={ref}>
      <button type="button" className="icon-round account-btn" aria-label={t('Account and feedback')} title={account?.displayName ?? t('Account and feedback')} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {session && account ? (
          <Avatar src={account.avatar} name={account.displayName} size={38} />
        ) : (
          <span className="icon-svg" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="12" cy="8" r="3.6" />
              <path d="M4.5 20c.8-4 3.7-6 7.5-6s6.7 2 7.5 6" />
            </svg>
          </span>
        )}
      </button>
      {open && (
        <nav className="home-menu account-menu" aria-label={t('Account and feedback')}>
          {session ? (
            <>
              <p className="account-who">{account?.displayName ?? '…'}</p>
              <button type="button" onClick={run(() => goTo('profile'))}>{t('Profile')}</button>
              {isAdmin && <button type="button" onClick={run(() => goTo('admin'))}>{t('Analytics')}</button>}
              <button type="button" onClick={run(signOut)}>{t('Log out')}</button>
            </>
          ) : (
            <button type="button" onClick={run(() => goTo('login'))}>{t('Sign in')}</button>
          )}
          <button type="button" onClick={run(() => openFeedback('report'))}>{t('Report a problem')}</button>
          <button type="button" onClick={run(() => openFeedback('suggestion'))}>{t('Suggest an idea')}</button>
        </nav>
      )}
    </div>
  );
}
