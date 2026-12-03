import { useState } from 'react';

/**
 * Developer tools, behind one burger button at the top left of every screen.
 * Shown only in development builds. Nothing here changes the rules of the game.
 */
export interface DevMenuProps {
  testMode: boolean;
  onTestMode: (on: boolean) => void;
  onCrash: () => void;
  /** Only passed while a game is running. */
  onFinishCoin?: () => void;
}

export function DevMenu({ testMode, onTestMode, onCrash, onFinishCoin }: DevMenuProps) {
  const [open, setOpen] = useState(false);
  if (!import.meta.env.DEV) return null;
  return (
    <div
      className="dev-menu"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <button
        type="button"
        className="dev-burger"
        aria-label="Developer tools"
        aria-expanded={open}
        aria-controls="dev-panel"
        onClick={() => setOpen((o) => !o)}
      >
        <span />
        <span />
        <span />
      </button>
      {open && (
        <section id="dev-panel" className="dev-panel" aria-label="Developer tools">
          <h2>Developer</h2>
          <label className="switch">
            <input type="checkbox" checked={testMode} onChange={(e) => onTestMode(e.target.checked)} />
            <span className="switch-track" aria-hidden="true"><span className="switch-knob" /></span>
            <span>Test mode</span>
          </label>
          {onFinishCoin && (
            <button type="button" className="dev-item" onClick={onFinishCoin}>Finish one coin</button>
          )}
          <button
            type="button"
            className="dev-item"
            onClick={() => {
              setOpen(false);
              onCrash();
            }}
          >
            Test the error screen
          </button>
        </section>
      )}
    </div>
  );
}
