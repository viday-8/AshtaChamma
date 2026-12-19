import { useEffect, useState } from 'react';
import { adminFetch } from './session';
import { NO_SITE_THEME, SITE_THEMES, cleanSiteTheme, type SiteThemeId, type SiteThemeState } from '../net/siteTheme';
import { PALETTES } from '../persist/store';
import { showSiteThemeNow } from '../theme/siteThemeStore';
import { t } from '../i18n';

/**
 * The Themes tab (admin only). Default themes are the colour palettes every player can pick for themselves.
 * Custom themes are looks the admin switches on for the whole game: choose one, then decide whether everyone
 * gets it (publish) or only the admin sees it (a private preview).
 */
export function ThemesAdmin() {
  const [state, setState] = useState<SiteThemeState>(NO_SITE_THEME);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void adminFetch<SiteThemeState>('/api/admin/site-theme').then((res) => {
      if (!alive) return;
      if (res.ok) setState(cleanSiteTheme(res.data));
      else setError(res.error);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const save = async (next: SiteThemeState) => {
    const before = state;
    setState(next);
    setSaving(true);
    setError(null);
    const res = await adminFetch<SiteThemeState>('/api/admin/site-theme', { body: next });
    setSaving(false);
    if (!res.ok) {
      setState(before);
      setError(res.error);
      return;
    }
    const saved = cleanSiteTheme(res.data);
    setState(saved);
    showSiteThemeNow(saved);
  };

  const choose = (id: SiteThemeId | null) => void save({ theme: id, published: id ? state.published : false });
  const publish = (everyone: boolean) => void save({ theme: state.theme, published: everyone });

  return (
    <div className="adm-themes">
      <section className="adm-card" aria-labelledby="th-default">
        <h2 id="th-default">{t('Default themes')}</h2>
        <p className="adm-note">{t('The colour palettes in Settings. Every player picks their own; they are used whenever no custom theme is on.')}</p>
        <div className="adm-swatches">
          {PALETTES.map((p) => (
            <span key={p.name} className="adm-swatch" title={p.label}>
              <i style={{ background: p.swatch }} />
              {p.label}
            </span>
          ))}
        </div>
      </section>

      <section className="adm-card" aria-labelledby="th-custom">
        <h2 id="th-custom">{t('Custom themes')}</h2>
        <p className="adm-note">{t('Only you can switch these on. A published theme replaces every player\u2019s palette; unpublished, only you see it.')}</p>
        {!loaded && <p className="adm-note">{t('Loading\u2026')}</p>}
        <div className="theme-cards" role="radiogroup" aria-label={t('Custom theme')}>
          <button type="button" role="radio" aria-checked={state.theme === null} className={`theme-card${state.theme === null ? ' is-on' : ''}`} onClick={() => choose(null)} disabled={saving}>
            <b>{t('None')}</b>
            <span>{t('Everyone uses the default theme they chose.')}</span>
          </button>
          {SITE_THEMES.map((th) => (
            <button key={th.id} type="button" role="radio" aria-checked={state.theme === th.id} className={`theme-card${state.theme === th.id ? ' is-on' : ''}`} onClick={() => choose(th.id)} disabled={saving}>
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

        <fieldset className="theme-audience" disabled={!state.theme || saving}>
          <legend>{t('Who sees it?')}</legend>
          <label className={!state.published ? 'is-on' : ''}>
            <input type="radio" name="audience" checked={!state.published} onChange={() => publish(false)} />
            <span>
              <b>{t('Only me (admin)')}</b>
              <em>{t('A private preview. Players keep their own palette.')}</em>
            </span>
          </label>
          <label className={state.published ? 'is-on' : ''}>
            <input type="radio" name="audience" checked={state.published} onChange={() => publish(true)} />
            <span>
              <b>{t('Everyone')}</b>
              <em>{t('Every player gets this theme as their default, until you switch it off.')}</em>
            </span>
          </label>
        </fieldset>

        <p className={`theme-status${state.theme && state.published ? ' is-live' : ''}`} role="status">
          {!state.theme ? t('No custom theme is on.') : state.published ? t('Live for everyone.') : t('Preview: only you can see it.')}
        </p>
        {error && <p className="adm-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
