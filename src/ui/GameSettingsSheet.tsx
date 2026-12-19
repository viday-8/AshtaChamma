import { useEffect, useRef, useState } from 'react';
import { loadSettings, saveSettings, PALETTES, type Settings } from '../persist/store';
import { applyAccessibility } from './accessibility';
import { applyFeedbackSettings } from './sound';
import { t } from '../i18n';

/**
 * Settings from inside a game: the colour palette, sounds and vibration (no need to leave the game). Changes are a preview until Save.
 * It draws inside the game screen, so it also shows in fullscreen.
 */
export function GameSettingsSheet({ onClose, onChanged }: { onClose: () => void; onChanged: (settings: Settings) => void }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  // A draft: the palette shows as a preview, everything is kept only on Save. Cancel puts the saved look back.
  const saved = useRef<Settings>(settings);
  const dirty = settings.palette !== saved.current.palette || settings.sound !== saved.current.sound || settings.vibration !== saved.current.vibration;
  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    applyAccessibility(next);
  };
  const cancel = () => {
    applyAccessibility(saved.current);
    onClose();
  };
  const save = () => {
    const next = { ...loadSettings(), palette: settings.palette, sound: settings.sound, vibration: settings.vibration };
    saveSettings(next);
    applyAccessibility(next);
    applyFeedbackSettings(next);
    onChanged(next);
    window.dispatchEvent(new Event('ashta-settings-saved'));
    onClose();
  };
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="overlay game-settings-overlay" onClick={cancel}>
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
          <button type="button" className="btn-secondary" onClick={cancel}>{t('Cancel')}</button>
          <button type="button" className="btn-primary" onClick={save} disabled={!dirty}>{t('Save')}</button>
        </div>
      </div>
    </div>
  );
}
