import { useEffect, useRef, useState } from 'react';
import { guestName } from '../account/guest';
import { CoinChip, CoinsDialog } from './Coins';
import { FriendsButton } from './Friends';
import { VersionTag } from './VersionTag';
import { XpRing } from './LevelBar';
import { levelOf } from '../game/xp';
import { Avatar } from '../account/AccountScreens';
import { useAccount } from '../account/account';
import { signOut, useSession } from '../admin/session';
import { t } from '../i18n';
import { goTo } from './appNav';
import { openFeedback } from './FeedbackDialog';
import { MenuItem } from './MenuItems';
import { useExclusiveMenu } from './menuBus';

/**
 * What the menu button shows: the signed-in player's own picture (in its XP ring, with the level), or three lines for a
 * guest or someone not signed in. No logo and no placeholder letter for them.
 */
export function MenuFace({ plain = false }: { /** A menu button next to the account button: just the three lines (the picture is already shown once). */ plain?: boolean }) {
  const session = useSession();
  const account = useAccount();
  if (!session || plain) return <span className="burger-lines" aria-hidden="true"><i /><i /><i /></span>;
  return <XpRing xp={account?.xp ?? 0} level={!!account}><Avatar src={account?.avatar} name={account?.displayName ?? '?'} size={30} /></XpRing>;
}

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
          <p className="account-who with-pic">
            <XpRing xp={account?.xp ?? 0}><Avatar src={account?.avatar} name={account?.displayName ?? '?'} size={30} /></XpRing>
            <span>{account?.displayName ?? '…'} <span className="level-badge">{t('Level {n}', { n: levelOf(account?.xp ?? 0) })}</span></span>
          </p>
          <MenuItem icon="profile" label={t('Profile')} onClick={run(() => goTo('profile'))} />
          {isAdmin && <MenuItem icon="analytics" label={t('Analytics')} onClick={run(() => goTo('admin'))} />}
          {isAdmin && <MenuItem icon="reactions" label={t('Reactions')} onClick={run(() => goTo('reactions'))} />}
        </>
      ) : (
        <>
          <p className="account-who">
            <span>{guestName()} <small>({t('guest')})</small></span>
          </p>
          <MenuItem icon="signin" label={t('Sign in')} onClick={run(() => goTo('login'))} />
        </>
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

  const [coinsOpen, setCoinsOpen] = useState(false);
  const who = session && account ? account.displayName : guestName();

  return (
    <div className="home-menu-wrap account-wrap" ref={ref}>
      {/* The coins and the account, together, on every screen that has a top bar */}
      <div className="account-cluster">
        <FriendsButton />
        {/* A guest's coins are not shown: guests can bet up to 100, and sign in for more. */}
        {session && <CoinChip compact className="top-coins" onClick={() => { setOpen(false); setCoinsOpen(true); }} />}
        <button type="button" className="icon-round account-btn" aria-label={t('Account and feedback')} title={who} aria-expanded={open} onClick={() => setOpen(!open)}>
          <MenuFace />
        </button>
      </div>
      {coinsOpen && <CoinsDialog onClose={() => setCoinsOpen(false)} onSignIn={() => goTo('login')} />}
      {open && (
        <nav className="home-menu account-menu" aria-label={t('Account and feedback')}>
          <AccountMenuItems onPick={() => setOpen(false)} />
          <LogoutItem onPick={() => setOpen(false)} />
          <VersionTag />
        </nav>
      )}
    </div>
  );
}
