import { useEffect, useRef, useState } from 'react';
import { cleanChatText, CHAT_MAX_LENGTH, CHAT_SHOW_MS } from '../net/chat';
import type { GameTransport } from '../net/transport';

interface Bubble {
  key: number;
  name: string;
  text: string;
}

/** Keeps at most this many bubbles on screen at once. */
const MAX_BUBBLES = 4;

/**
 * Online chat: a small button opens one input line. Each message pops up for a few seconds and
 * disappears. Nothing is kept, so there is no history to scroll back through.
 */
export function OnlineChat({ transport }: { transport: GameTransport }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const nextKey = useRef(0);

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
  };

  return (
    <div className="chat-dock">
      <div className="chat-bubbles" aria-live="polite">
        {bubbles.map((b) => (
          <div key={b.key} className="chat-bubble">
            <span className="chat-name">{b.name}</span> {b.text}
          </div>
        ))}
      </div>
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
            aria-label="Message"
            placeholder="Message"
            value={draft}
            maxLength={CHAT_MAX_LENGTH}
            autoFocus
            autoComplete="off"
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="chat-send" disabled={!cleanChatText(draft)}>
            Send
          </button>
          <button type="button" className="chat-close" aria-label="Close chat" onClick={() => setOpen(false)}>
            ×
          </button>
        </form>
      ) : (
        <button type="button" className="chat-toggle" aria-label="Open chat" title="Chat" onClick={() => setOpen(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 5.5h16v10H9.5L5 19v-3.5H4z" />
          </svg>
        </button>
      )}
    </div>
  );
}
