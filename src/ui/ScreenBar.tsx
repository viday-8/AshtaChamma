import { type ReactNode } from 'react';

import { t } from '../i18n';
import { AccountMenu } from './AccountMenu';
import { MenuItem } from './MenuItems';
import { useExclusiveMenu } from './menuBus';
/** The home icon (a small house). */
export function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 11.2 12 4.5l8 6.7" />
      <path d="M6.5 10v9.5h11V10" />
      <path d="M10 19.5v-5h4v5" />
    </svg>
  );
}

/**
 * The top bar for every screen that has no bar of its own: Home on the left, and a menu on the right
 * with Home and the developer tools.
 */
export function ScreenBar({ onHome, dev }: { onHome: () => void; dev?: ReactNode }) {
  const [open, setOpen] = useExclusiveMenu('screen');
  return (
    <div className="screen-bar">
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
        </button>
        {open && (
          <nav className="home-menu" aria-label={t('More')}>
            <MenuItem icon="home" label={t('Home')} onClick={() => { setOpen(false); onHome(); }} />
            {dev}
          </nav>
        )}
      </div>
      </div>
    </div>
  );
}
