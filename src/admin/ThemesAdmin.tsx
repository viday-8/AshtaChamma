import { useEffect, useState } from 'react';
import { adminFetch } from './session';
import { NO_SITE_THEME, SITE_THEMES, cleanSiteTheme, type SiteThemeId, type SiteThemeState } from '../net/siteTheme';
import { loadSiteTheme, previewSiteTheme, showSiteThemeNow } from '../theme/siteThemeStore';
import { Ico } from '../ui/Ico';
import { t } from '../i18n';

/**
 * Custom site themes, in Settings > Appearance (shown to the admin only; the server checks the admin token too).
 * The default themes are the colour palettes every player picks for themselves, right above this. Choosing a theme
 * here only PREVIEWS it on the admin's screen. Nothing is saved, and nobody else sees it, until Apply is pressed:
 * then it is saved, and either everyone gets it (published) or only the admin does (a private preview).
 */
export function ThemesAdmin() {
  /** What the server has now. */
  const [live, setLive] = useState<SiteThemeState>(NO_SITE_THEME);
  /** What is chosen here, not applied yet. */
  const [pick, setPick] = useState<SiteThemeId | null>(null);
  const [everyone, setEveryone] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void adminFetch<SiteThemeState>('/api/admin/site-theme').then((res) => {
      if (!alive) return;
      if (res.ok) {
        const s = cleanSiteTheme(res.data);
        setLive(s);
        setPick(s.theme);
        setEveryone(s.published);
      } else setError(res.error);
      setLoaded(true);
    });
    return () => {
      alive = false;
      // Leaving without applying: the screen goes back to what the server says.
      void loadSiteTheme();
    };
  }, []);

  const dirty = pick !== live.theme || (pick !== null && everyone !== live.published);

  const choose = (id: SiteThemeId | null) => {
    setPick(id);
    setDone(false);
    if (!id) setEveryone(false);
    previewSiteTheme(id);
  };

  const apply = async () => {
    const next: SiteThemeState = { theme: pick, published: pick !== null && everyone };
    setSaving(true);
    setError(null);
    const res = await adminFetch<SiteThemeState>('/api/admin/site-theme', { body: next });
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const saved = cleanSiteTheme(res.data);
    setLive(saved);
    setPick(saved.theme);
    setEveryone(saved.published);
    showSiteThemeNow(saved);
    setDone(true);
  };

  return (
    <div className="adm-themes is-embedded">
      <section className="theme-admin" aria-labelledby="th-custom">
        <h3 id="th-custom" className="sr-only">{t('Custom themes (admin)')}</h3>
        <p className="adm-note">{t('Only you can switch these on. Picking one is a preview on your screen. Press Apply to save it. A published theme replaces every player\u2019s palette.')}</p>
        {!loaded && <p className="adm-note">{t('Loading\u2026')}</p>}
        <div className="theme-cards" role="radiogroup" aria-label={t('Custom theme')}>
          <button type="button" role="radio" aria-checked={pick === null} className={`theme-card${pick === null ? ' is-on' : ''}`} onClick={() => choose(null)} disabled={saving}>
            <b>{t('None')}</b>
            <span>{t('Everyone uses the default theme they chose.')}</span>
          </button>
          {SITE_THEMES.map((th) => (
            <button key={th.id} type="button" role="radio" aria-checked={pick === th.id} className={`theme-card${pick === th.id ? ' is-on' : ''}`} onClick={() => choose(th.id)} disabled={saving}>
              <div className="theme-card-swatches">
                {th.swatches.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </div>
              <b>{th.label}</b>
              <span>{th.blurb}</span>
            </button>
          ))}
        </div>

        <fieldset className="theme-audience" disabled={!pick || saving}>
          <legend>{t('Who sees it?')}</legend>
          <label className={!everyone ? 'is-on' : ''}>
            <input type="radio" name="audience" checked={!everyone} onChange={() => { setEveryone(false); setDone(false); }} />
            <span>
              <b>{t('Only me (admin)')}</b>
              <em>{t('A private preview. Players keep their own palette.')}</em>
            </span>
          </label>
          <label className={everyone ? 'is-on' : ''}>
            <input type="radio" name="audience" checked={everyone} onChange={() => { setEveryone(true); setDone(false); }} />
            <span>
              <b>{t('Everyone')}</b>
              <em>{t('Every player gets this theme as their default, until you switch it off.')}</em>
            </span>
          </label>
        </fieldset>

        <div className="theme-apply">
          <button type="button" className="btn-primary" onClick={() => void apply()} disabled={!dirty || saving}>
            <Ico name="check" size={18} />
            {saving ? t('Applying\u2026') : t('Apply theme')}
          </button>
          {dirty && <span className="theme-status">{t('Preview only. Not applied yet.')}</span>}
        </div>

        <p className={`theme-status${live.theme && live.published ? ' is-live' : ''}`} role="status">
          {done && !dirty ? `${t('Applied.')} ` : ''}
          {!live.theme ? t('No custom theme is on.') : live.published ? t('Live for everyone.') : t('Applied for you only (a private preview).')}
        </p>
        {error && <p className="adm-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
