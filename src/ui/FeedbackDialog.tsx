import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { SUGGESTION_CATEGORIES, type SuggestionCategory } from '../net/telemetryTypes';
import { buildReport, sendReport, sendSuggestion } from '../diagnostics/report';
import { t } from '../i18n';
import { useSpeechInput } from './speech';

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
  // In fullscreen only the fullscreen element is drawn, so the dialog opens inside it (and follows the game in and out).
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    document.addEventListener('fullscreenchange', redraw);
    return () => document.removeEventListener('fullscreenchange', redraw);
  }, []);
  return kind ? createPortal(<FeedbackDialog kind={kind} onClose={close} />, document.fullscreenElement ?? document.body) : null;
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
  // Voice: what is said is added to the end of the text.
  const voice = useSpeechInput((said) => setText((cur) => `${cur}${cur && !/\s$/.test(cur) ? ' ' : ''}${said}`.slice(0, kind === 'report' ? 2000 : 1500)));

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
                ? t('Tell us briefly what happened.')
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
            <div className="feedback-input">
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
            {voice.supported && (
              <button
                type="button"
                className={`feedback-mic${voice.listening ? ' is-listening' : ''}`}
                aria-pressed={voice.listening}
                aria-label={voice.listening ? t('Stop listening') : t('Speak instead of typing')}
                title={voice.listening ? t('Stop listening') : t('Speak instead of typing')}
                onClick={voice.toggle}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
              </button>
            )}
            </div>
            {voice.supported && (
              <p className="muted small" role="status">
                {voice.listening ? t('Listening… speak in English.') : t('Tap the microphone to speak in English. Your browser turns it into text.')}
              </p>
            )}
            {voice.error && (
              <p role="alert" className="error-text">
                {t(voice.error)}
              </p>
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
