import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cleanChatText, CHAT_MAX_LENGTH, CHAT_SHOW_MS } from '../net/chat';
import type { GameTransport } from '../net/transport';

import { t } from '../i18n';
interface Bubble {
  key: number;
  name: string;
  text: string;
}

/** Keeps at most this many bubbles on screen at once. The oldest one is dropped when a new one arrives. */
const MAX_BUBBLES = 8;
/** How long a bubble takes to slide up when a newer message arrives (ms). */
const RISE_MS = 260;

/**
 * Online chat: a small button opens one input line. Each message stays for a few seconds, then
 * fades out. New messages arrive at the bottom and older ones slide up. Nothing is kept, so there
 * is no history to scroll back through.
 */
export function OnlineChat({ transport }: { transport: GameTransport }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const nextKey = useRef(0);
  const listRef = useRef<HTMLUListElement>(null);
  /** Where each bubble was on screen before this update, so it can slide from there. */
  const tops = useRef(new Map<number, number>());

  // Slide: a bubble that moved (because a newer one arrived) animates from its old place.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const next = new Map<number, number>();
    for (const el of Array.from(list.querySelectorAll<HTMLElement>('[data-bubble]'))) {
      const key = Number(el.dataset.bubble);
      const top = el.getBoundingClientRect().top;
      next.set(key, top);
      const before = tops.current.get(key);
      if (before !== undefined && Math.abs(before - top) > 0.5 && typeof el.animate === 'function') {
        el.animate(
          [{ transform: `translateY(${before - top}px)` }, { transform: 'translateY(0)' }],
          { duration: RISE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        );
      }
    }
    tops.current = next;
  }, [bubbles]);

  useEffect(() => {
    if (!transport.subscribeToChat) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const off = transport.subscribeToChat((event) => {
      nextKey.current += 1;
      const key = nextKey.current;
      setBubbles((list) => [...list.slice(-(MAX_BUBBLES - 1)), { key, name: event.name, text: event.text }]);
      const timer = setTimeout(() => {
        timers.delete(timer);
        setBubbles((list) => list.filter((b) => b.key !== key));
      }, CHAT_SHOW_MS);
      timers.add(timer);
    });
    return () => {
      off();
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, [transport]);

  // Escape closes the input.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const send = () => {
    const text = cleanChatText(draft);
    if (!text || !transport.sendChat) return;
    transport.sendChat(text);
    setDraft('');
    // After sending, the input closes and only the chat icon is left.
    setOpen(false);
  };

  return (
    <div className="chat-dock">
      <ul ref={listRef} className="chat-bubbles" aria-live="polite">
        {bubbles.map((b) => (
          <li key={b.key} data-bubble={b.key}>
            <div className="chat-bubble">
              <span className="chat-name">{b.name}</span> {b.text}
            </div>
          </li>
        ))}
      </ul>
      {open ? (
        <form
          className="chat-form"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            className="chat-input"
            aria-label={t('Message')}
            placeholder={t('Message')}
            value={draft}
            maxLength={CHAT_MAX_LENGTH}
            autoFocus
            autoComplete="off"
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="chat-send" disabled={!cleanChatText(draft)}>
            {t('Send')}
          </button>
          <button type="button" className="chat-close" aria-label={t('Close chat')} onClick={() => setOpen(false)}>
            ×
          </button>
        </form>
      ) : (
        <button type="button" className="chat-toggle" aria-label={t('Open chat')} title={t('Chat')} onClick={() => setOpen(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 5.5h16v10H9.5L5 19v-3.5H4z" />
          </svg>
        </button>
      )}
    </div>
  );
}
