import { useEffect, useState } from 'react';
import { loadSettings, saveSettings, PALETTES, type Settings } from '../persist/store';
import { applyAccessibility } from './accessibility';
import { applyFeedbackSettings, play } from './sound';
import { t } from '../i18n';

/**
 * Settings from inside a game: the colour palette, sounds and vibration, changed on the spot (no need to leave the game).
 * It draws inside the game screen, so it also shows in fullscreen.
 */
export function GameSettingsSheet({ onClose, onChanged }: { onClose: () => void; onChanged: (settings: Settings) => void }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
    applyAccessibility(next);
    applyFeedbackSettings(next);
    onChanged(next);
    if (patch.sound) play('tap');
  };

  return (
    <div className="overlay game-settings-overlay" onClick={onClose}>
      <div className="overlay-card game-settings-card" role="dialog" aria-modal="true" aria-labelledby="game-settings-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="game-settings-title">{t('Settings')}</h2>

        <fieldset className="theme-picker palette-picker">
          <legend>{t('Colour palette')}</legend>
          {PALETTES.map((pl) => (
            <button
              key={pl.name}
              type="button"
              className={`theme-chip${settings.palette === pl.name ? ' is-on' : ''}`}
              aria-pressed={settings.palette === pl.name}
              onClick={() => update({ palette: pl.name })}
            >
              <span className="theme-swatch" aria-hidden="true" style={{ background: pl.swatch }} />
              {t(pl.label)}
            </button>
          ))}
        </fieldset>

        <label className="checkbox">
          <input type="checkbox" checked={settings.sound} onChange={(e) => update({ sound: e.target.checked })} /> {t('Game sounds')}
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={settings.vibration} onChange={(e) => update({ vibration: e.target.checked })} /> {t('Vibration on phones')}
        </label>

        <div className="button-row">
          <button type="button" className="btn-primary" onClick={onClose}>{t('Done')}</button>
        </div>
      </div>
    </div>
  );
}
