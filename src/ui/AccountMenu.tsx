import { useEffect, useRef } from 'react';
import { Avatar } from '../account/AccountScreens';
import { useAccount } from '../account/account';
import { signOut, useSession } from '../admin/session';
import { t } from '../i18n';
import { goTo } from './appNav';
import { openFeedback } from './FeedbackDialog';
import { MenuItem } from './MenuItems';
import { useExclusiveMenu } from './menuBus';

/** The account entries, each with its icon: Sign in, or Profile, Analytics and Reactions (the last two for the admin only); then Suggest an idea. */
export function AccountMenuItems({ onPick }: { onPick: () => void }) {
  const session = useSession();
  const account = useAccount();
  const isAdmin = session ? session.role !== 'user' : false;
  const run = (fn: () => void) => () => {
    onPick();
    fn();
  };
  return (
    <>
      {session ? (
        <>
          <p className="account-who">{account?.displayName ?? '…'}</p>
          <MenuItem icon="profile" label={t('Profile')} onClick={run(() => goTo('profile'))} />
          {isAdmin && <MenuItem icon="analytics" label={t('Analytics')} onClick={run(() => goTo('admin'))} />}
          {isAdmin && <MenuItem icon="reactions" label={t('Reactions')} onClick={run(() => goTo('reactions'))} />}
        </>
      ) : (
        <MenuItem icon="signin" label={t('Sign in')} onClick={run(() => goTo('login'))} />
      )}
      <MenuItem icon="suggest" label={t('Suggest an idea')} onClick={run(() => openFeedback('suggestion'))} />
    </>
  );
}

/** Log out: shown only when signed in, and always the last entry of a menu. */
export function LogoutItem({ onPick }: { onPick: () => void }) {
  const session = useSession();
  if (!session) return null;
  return (
    <MenuItem
      icon="logout"
      label={t('Log out')}
      danger
      onClick={() => {
        onPick();
        signOut();
      }}
    />
  );
}

/**
 * The person icon (or the signed-in player's own picture) with its menu. Opening it closes any other menu.
 */
export function AccountMenu() {
  const [open, setOpen] = useExclusiveMenu('account');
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
  }, [open, setOpen]);

  return (
    <div className="home-menu-wrap account-wrap" ref={ref}>
      <button type="button" className="icon-round account-btn" aria-label={t('Account and feedback')} title={account?.displayName ?? t('Account and feedback')} aria-expanded={open} onClick={() => setOpen(!open)}>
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
          <AccountMenuItems onPick={() => setOpen(false)} />
          <LogoutItem onPick={() => setOpen(false)} />
        </nav>
      )}
    </div>
  );
}
