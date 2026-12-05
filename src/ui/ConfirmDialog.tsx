import { useEffect, useRef } from 'react';
import { t } from '../i18n';

export interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** The confirm button is styled as a warning (for things that cannot be undone). */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * The game's own confirmation box, in the same glass style as the other game panels. It replaces
 * the browser's built-in alert boxes. Escape or a tap outside the box cancels. Cancel is focused first.
 */
export function ConfirmDialog({ title, message, confirmLabel, cancelLabel = 'Cancel', danger = false, onConfirm, onCancel }: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const cancelFn = useRef(onCancel);
  cancelFn.current = onCancel;

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelFn.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="overlay confirm-overlay" onClick={() => cancelFn.current()}>
      <div
        className="overlay-card confirm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-title">{t(title)}</h2>
        <p id="confirm-message">{t(message)}</p>
        <div className="button-row">
          <button type="button" ref={cancelRef} onClick={onCancel}>
            {t(cancelLabel)}
          </button>
          <button type="button" className={danger ? 'confirm-danger' : 'confirm-ok'} onClick={onConfirm}>
            {t(confirmLabel)}
          </button>
        </div>
      </div>
    </div>
  );
}
