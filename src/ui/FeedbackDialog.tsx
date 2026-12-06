import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { SUGGESTION_CATEGORIES, type SuggestionCategory } from '../net/telemetryTypes';
import { buildReport, sendReport, sendSuggestion } from '../diagnostics/report';
import { t } from '../i18n';

/* ───────── Report a problem / Suggest an idea: one small dialog, opened from any menu ───────── */

export type FeedbackKind = 'report' | 'suggestion';

let open: FeedbackKind | null = null;
const listeners = new Set<() => void>();

/** Opens the dialog. Any menu can call this; the FeedbackHost in the App draws it. */
export function openFeedback(kind: FeedbackKind): void {
  open = kind;
  listeners.forEach((l) => l());
}

function close(): void {
  open = null;
  listeners.forEach((l) => l());
}

export function FeedbackHost() {
  const kind = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => open,
  );
  return kind ? <FeedbackDialog kind={kind} onClose={close} /> : null;
}

const CATEGORY_LABELS: Record<SuggestionCategory, string> = {
  gameplay: 'Gameplay',
  design: 'Look and feel',
  'new-feature': 'New feature',
  other: 'Something else',
};

function FeedbackDialog({ kind, onClose }: { kind: FeedbackKind; onClose: () => void }) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<SuggestionCategory>('gameplay');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // What a report will contain is worked out when the dialog opens, so the person can read it.
  const [preview] = useState(() => (kind === 'report' ? buildReport('') : null));

  useEffect(() => {
    boxRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const ready = text.trim().length >= 3 && status !== 'sending';

  const send = async () => {
    if (!ready) return;
    setStatus('sending');
    setError(null);
    const result = kind === 'report' ? await sendReport(buildReport(text)) : await sendSuggestion(text, category);
    if (result.ok) setStatus('sent');
    else {
      setStatus('idle');
      setError(result.error);
    }
  };

  const title = kind === 'report' ? t('Report a problem') : t('Suggest an idea');
  return (
    <div className="overlay feedback-overlay" onClick={onClose}>
      <div className="overlay-card feedback-card" role="dialog" aria-modal="true" aria-labelledby="feedback-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="feedback-title">{title}</h2>
        {status === 'sent' ? (
          <>
            <p className="feedback-thanks" role="status">
              {kind === 'report' ? t('Thank you. Your report was sent, and it will help fix the problem.') : t('Thank you! Your idea was sent.')}
            </p>
            <div className="button-row">
              <button type="button" className="btn-primary" onClick={onClose}>{t('Close')}</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted small">
              {kind === 'report'
                ? t('Tell us what went wrong. The last 20 steps of the game are sent with it, so we can see exactly what happened.')
                : t('What would make the game better? Every idea is read.')}
            </p>
            {kind === 'suggestion' && (
              <div className="feedback-cats" role="group" aria-label={t('Kind of idea')}>
                {SUGGESTION_CATEGORIES.map((c) => (
                  <button key={c} type="button" className={`theme-chip${category === c ? ' is-on' : ''}`} aria-pressed={category === c} onClick={() => setCategory(c)}>
                    {t(CATEGORY_LABELS[c])}
                  </button>
                ))}
              </div>
            )}
            <textarea
              ref={boxRef}
              className="feedback-text"
              rows={4}
              maxLength={kind === 'report' ? 2000 : 1500}
              value={text}
              aria-label={kind === 'report' ? t('What went wrong?') : t('Your idea')}
              placeholder={kind === 'report' ? t('What went wrong?') : t('Your idea')}
              onChange={(e) => setText(e.target.value)}
            />
            {preview && (
              <details className="feedback-preview">
                <summary>{t('What will be sent ({n} steps)', { n: preview.steps.length })}</summary>
                {preview.steps.length === 0 ? (
                  <p className="muted small">{t('No steps yet.')}</p>
                ) : (
                  <ol>
                    {preview.steps.map((s) => (
                      <li key={s.n}>
                        <strong>{s.kind}</strong> {s.text}
                        {s.detail && <small>{s.detail}</small>}
                      </li>
                    ))}
                  </ol>
                )}
                <p className="muted small">{t('No names or chat are included. Players are shown as Seat 1, Seat 2…')}</p>
              </details>
            )}
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
            <div className="button-row">
              <button type="button" onClick={onClose}>{t('Cancel')}</button>
              <button type="button" className="btn-primary" disabled={!ready} onClick={() => void send()}>
                {status === 'sending' ? t('Sending…') : t('Send')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
