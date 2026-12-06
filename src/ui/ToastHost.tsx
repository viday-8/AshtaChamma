import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { dismissToast, getToasts, subscribeToasts } from './toastBus';

/** Shows the messages from notify(). In fullscreen it draws inside the fullscreen element, so it can be seen. */
export function ToastHost() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    document.addEventListener('fullscreenchange', redraw);
    return () => document.removeEventListener('fullscreenchange', redraw);
  }, []);
  if (toasts.length === 0) return null;
  return createPortal(
    <div className="toast-stack" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'} onClick={() => dismissToast(toast.id)}>
          <span className="toast-mark" aria-hidden="true">{toast.kind === 'ok' ? '✓' : toast.kind === 'error' ? '!' : 'i'}</span>
          {toast.text}
        </div>
      ))}
    </div>,
    document.fullscreenElement ?? document.body,
  );
}
