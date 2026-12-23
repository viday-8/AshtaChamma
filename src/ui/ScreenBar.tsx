import { type ReactNode } from 'react';

import { t } from '../i18n';
import { AccountMenu, AccountMenuItems, LogoutItem } from './AccountMenu';
import { LevelDot } from './LevelBar';
import { MenuItem } from './MenuItems';
import { useExclusiveMenu } from './menuBus';
/** The home icon (a small house). */
export function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  );
}

/**
 * The top bar for every screen that has no bar of its own: Home on the left, and a menu on the right
 * with Home and the developer tools.
 */
export function ScreenBar({ onHome, dev, bottom }: { onHome: () => void; dev?: ReactNode; /** Phones and tablets: the bar sits at the bottom, in reach of the thumb. */ bottom?: boolean }) {
  const [open, setOpen] = useExclusiveMenu('screen');
  return (
    <div className={`screen-bar${bottom ? ' is-bottom' : ''}`}>
      <button type="button" className="icon-round home-btn" aria-label={t('Home')} title={t('Home')} onClick={onHome}>
        <span className="icon-svg"><HomeIcon /></span>
      </button>
      <div className="screen-bar-right">
      <AccountMenu />
      <div className="home-menu-wrap">
        <button
          type="button"
          className="icon-round"
          aria-label={t('Menu')}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className="burger-lines" aria-hidden="true"><i /><i /><i /></span>
          <LevelDot />
        </button>
        {open && (
          <nav className="home-menu" aria-label={t('More')}>
            <MenuItem icon="home" label={t('Home')} onClick={() => { setOpen(false); onHome(); }} />
            {dev}
            <div className="menu-account-items">
              <AccountMenuItems onPick={() => setOpen(false)} />
              <LogoutItem onPick={() => setOpen(false)} />
            </div>
          </nav>
        )}
      </div>
      </div>
    </div>
  );
}
