import { APP_VERSION } from '../version';

/** "V0.2.0": very light, for the corner of a screen (`corner`) or the bottom of a menu. */
export function VersionTag({ corner = false }: { corner?: boolean }) {
  return <small className={corner ? 'app-version app-version-corner' : 'app-version menu-version'} aria-label={`Version ${APP_VERSION}`}>V{APP_VERSION}</small>;
}
