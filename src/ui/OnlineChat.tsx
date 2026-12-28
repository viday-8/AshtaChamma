import platformLogo from '../assets/platform-logo.png';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Ico } from './Ico';
import { useOverlayRoot } from './overlayRoot';
import { cleanChatText, CHAT_MAX_LENGTH, CHAT_SHOW_MS, TYPING_EXPIRE_MS, type TypingKind, type VoiceNote } from '../net/chat';
import { typingSignalFor } from './typingSignal';
import { VoiceBubble, VoiceMic } from './VoiceNote';
import { voicePlayer } from './voiceAudio';
import type { GameTransport } from '../net/transport';

import { t } from '../i18n';
interface Bubble {
  key: number;
  name: string;
  text: string;
  voice?: VoiceNote;
  /** A line from the game itself ("Vidhi"), not from a player. */
  system?: boolean;
  /** A voice note from someone else: it plays by itself and clears a second after it has played. */
  incoming?: boolean;
  /** The note has played: it fades out and is gone a second later. */
  leaving?: boolean;
  /** How long this bubble stays (ms). A voice note stays for its own length as well, so it can be played. */
  showMs: number;
}

/** Keeps at most this many bubbles on screen at once. The oldest one is dropped when a new one arrives. */
const MAX_BUBBLES = 8;
/** Makes room for one more bubble: the oldest goes, but a voice note still waiting to play or playing is kept. */
function dropOldest<T extends { incoming?: boolean; voice?: unknown; leaving?: boolean }>(list: T[]): T[] {
  if (list.length < MAX_BUBBLES) return list;
  const at = list.findIndex((b) => !(b.voice && b.incoming && !b.leaving));
  return list.filter((_, i) => i !== (at < 0 ? 0 : at));
}
/** How long a bubble takes to slide up when a newer message arrives (ms). */
const RISE_MS = 260;

/**
 * Online chat: a small button opens one input line. Each message stays for a few seconds, then
 * fades out. New messages arrive at the bottom and older ones slide up. Nothing is kept, so there
 * is no history to scroll back through.
 */
export function OnlineChat({ transport, systemNotes, spectator = false, systemOnly = false }: { transport: GameTransport; /** Lines from Vidhi, in order. Every new key is shown, so several in one batch all appear. */ systemNotes?: { key: number; text: string }[]; /** A viewer can chat but not send voice notes. */ spectator?: boolean; /** Local games: only Vidhi's lines, no chat box and no mic. */ systemOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const root = useOverlayRoot();
  // Phones and tablets: a pop-up card above the keyboard. Computers: the input opens beside the chat icon, as it always did.
  const [compact, setCompact] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1024px), (pointer: coarse)').matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 1024px), (pointer: coarse)');
    const on = () => setCompact(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // On phones and tablets the keyboard covers the lower part of the screen. The chat card is centred in the part
  // that is still visible, so the box and the Send button never hide behind the keyboard.
  const [view, setView] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    if (!open || !compact) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const sync = () => setView({ top: vv.offsetTop, height: vv.height });
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
      setView(null);
    };
  }, [open, compact]);
  // Who else is typing, speaking or reacting right now (each fades by itself if their signal stops).
  const [typers, setTypers] = useState<Record<number, { name: string; kind: TypingKind }>>({});
  const signal = typingSignalFor(transport);
  // "typing…": while the box has text that was changed in the last 3 seconds.
  useEffect(() => {
    if (!open || !draft.trim()) { signal.set('chat', null); return; }
    signal.set('chat', 'text');
    const idle = setTimeout(() => signal.set('chat', null), 3000);
    return () => clearTimeout(idle);
  }, [open, draft, signal]);
  useEffect(() => () => { signal.set('chat', null); signal.set('voice', null); }, [signal]);
  // The first tap or key press lets incoming voice notes play by themselves (phones insist on a tap first).
  useEffect(() => {
    if (systemOnly) return;
    const wake = () => voicePlayer.unlock();
    const evs = ['pointerdown', 'touchstart', 'keydown'] as const;
    for (const ev of evs) window.addEventListener(ev, wake, { once: true, passive: true });
    return () => { for (const ev of evs) window.removeEventListener(ev, wake); };
  }, [systemOnly]);
  /** The data of the note I just sent: the room sends it back to me too, and my own note should not play at me. */
  const lastSent = useRef<string | null>(null);
  const endTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = endTimers.current;
    return () => { timers.forEach((x) => clearTimeout(x)); timers.clear(); };
  }, []);
  const clearAfterPlay = (key: number) => {
    // Played: it fades out and is gone a second later. It cannot be replayed, and nothing of it is kept.
    setBubbles((list) => list.map((b) => (b.key === key ? { ...b, leaving: true } : b)));
    const timer = setTimeout(() => {
      endTimers.current.delete(timer);
      setBubbles((list) => list.filter((b) => b.key !== key));
    }, 1000);
    endTimers.current.add(timer);
  };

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

  // Lines from Vidhi (the game itself): shown like chat messages, then fade out like the others.
  const lastSystem = useRef(0);
  useEffect(() => {
    if (!systemNotes) return;
    const fresh = systemNotes.filter((n) => n.key > lastSystem.current);
    if (fresh.length === 0) return;
    lastSystem.current = Math.max(...fresh.map((n) => n.key));
    for (const note of fresh) {
      nextKey.current += 1;
      const key = nextKey.current;
      setBubbles((list) => [...dropOldest(list), { key, name: t('Vidhi'), text: note.text, system: true, showMs: CHAT_SHOW_MS }]);
      const timer = setTimeout(() => {
        endTimers.current.delete(timer);
        setBubbles((list) => list.filter((b) => b.key !== key));
      }, CHAT_SHOW_MS);
      endTimers.current.add(timer);
    }
  }, [systemNotes]);

  useEffect(() => {
    if (!transport.subscribeToChat) return;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const off = transport.subscribeToChat((event) => {
      nextKey.current += 1;
      const key = nextKey.current;
      const own = !!event.voice && event.voice.data === lastSent.current;
      // My own note only shows briefly, as a "sent" tick; a note from someone else stays until it has played.
      // A note from someone else stays until it has played (it may wait behind another voice); a long safety limit clears it if it never does.
      const showMs = event.voice ? (own ? 2500 : CHAT_SHOW_MS + event.voice.ms + 60000) : CHAT_SHOW_MS;
      setTypers((m) => { if (!(event.seat in m)) return m; const { [event.seat]: _gone, ...rest } = m; return rest; });
      setBubbles((list) => [...dropOldest(list), { key, name: event.name, text: event.text, voice: event.voice, incoming: !!event.voice && !own, showMs }]);
      const timer = setTimeout(() => {
        timers.delete(timer);
        setBubbles((list) => list.filter((b) => b.key !== key));
      }, showMs);
      timers.add(timer);
    });
    return () => {
      off();
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, [transport]);

  useEffect(() => {
    if (!transport.subscribeToTyping) return;
    const expire = new Map<number, ReturnType<typeof setTimeout>>();
    const drop = (seat: number) => setTypers((m) => { if (!(seat in m)) return m; const { [seat]: _gone, ...rest } = m; return rest; });
    const off = transport.subscribeToTyping((e) => {
      clearTimeout(expire.get(e.seat));
      if (e.kind === null) { drop(e.seat); return; }
      const kind = e.kind;
      setTypers((m) => (m[e.seat]?.kind === kind && m[e.seat]?.name === e.name ? m : { ...m, [e.seat]: { name: e.name, kind } }));
      expire.set(e.seat, setTimeout(() => drop(e.seat), TYPING_EXPIRE_MS));
    });
    return () => { off(); expire.forEach((x) => clearTimeout(x)); };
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

  const sendVoice = (note: VoiceNote) => {
    lastSent.current = note.data;
    transport.sendVoice?.(note);
  };
  // The mic sits beside the chat icon, outside the message box: hold it from the game screen, no need to open chat.
  const canVoice = !!transport.sendVoice && !spectator; // always shown: if this browser cannot record, tapping it says why
  const field = (
    <div className="chat-field">
      <input
        className="chat-input"
        aria-label={t('Message')}
        placeholder={t('Message')}
        value={draft}
        maxLength={CHAT_MAX_LENGTH}
        autoFocus
        autoComplete="off"
        enterKeyHint="send"
        onChange={(e) => setDraft(e.target.value)}
      />
      <button type="submit" className="chat-send" aria-label={t('Send')} title={t('Send')} disabled={!cleanChatText(draft)}>
        <Ico name="send" size={18} />
      </button>
    </div>
  );

  return (
    <div className="chat-dock">
      <ul ref={listRef} className="chat-bubbles" aria-live="polite">
        {bubbles.map((b) => (
          <li key={b.key} data-bubble={b.key} className={b.voice ? `is-voice${b.leaving ? ' is-leaving' : ''}` : undefined} style={b.voice ? ({ '--show': `${b.showMs}ms` } as CSSProperties) : undefined}>
            {b.voice ? (
              <VoiceBubble id={`v${b.key}`} name={b.name} note={b.voice} autoplay={b.incoming} onEnded={() => clearAfterPlay(b.key)} />
            ) : (
              <div className={`chat-bubble${b.system ? ' is-system' : ''}`}>
                {b.system && <img className="chat-avatar" src={platformLogo} alt="" aria-hidden="true" />}
                <span className="chat-name">{b.name}</span> {b.text}
              </div>
            )}
          </li>
        ))}
      </ul>
      {Object.keys(typers).length > 0 && (
        <ul className="chat-typing" aria-live="polite">
          {Object.entries(typers).map(([seat, who]) => (
            <li key={seat} className={`typing-${who.kind}`}>
              {who.kind === 'voice' ? <Ico name="mic" size={13} /> : null}
              <span>{who.kind === 'voice' ? t('{name} is speaking…', { name: who.name }) : t('{name} is typing…', { name: who.name })}</span>
              <i className="typing-dots" aria-hidden="true"><b /><b /><b /></i>
            </li>
          ))}
        </ul>
      )}
      {open && compact && createPortal(
        <div className="chat-scrim" onClick={() => setOpen(false)} style={view ? ({ '--vv-top': `${view.top}px`, '--vv-h': `${view.height}px` } as CSSProperties) : undefined}>
          <form
            className="chat-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <header className="chat-card-head">
              <span className="chat-card-title"><Ico name="chat" size={18} />{t('Chat')}</span>
              <button type="button" className="chat-close" aria-label={t('Close chat')} onClick={() => setOpen(false)}>
                <Ico name="x" size={18} />
              </button>
            </header>
            <div className="chat-quick" role="group" aria-label={t('Quick reactions')}>
              {['👍', '😂', '🔥', '👏', '😮', '🎉'].map((e) => (
                <button key={e} type="button" onClick={() => setDraft((d) => (d + e).slice(0, CHAT_MAX_LENGTH))}>{e}</button>
              ))}
            </div>
            {field}
            <span className="chat-count" aria-hidden="true">{draft.length}/{CHAT_MAX_LENGTH}</span>
          </form>
        </div>,
        root,
      )}
      {open && !compact && (
          <form
          className="chat-card chat-inline"
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <header className="chat-card-head">
            <span className="chat-card-title"><Ico name="chat" size={18} />{t('Chat')}</span>
            <button type="button" className="chat-close" aria-label={t('Close chat')} onClick={() => setOpen(false)}>
              <Ico name="x" size={18} />
            </button>
          </header>
          <div className="chat-quick" role="group" aria-label={t('Quick reactions')}>
            {['👍', '😂', '🔥', '👏', '😮', '🎉'].map((e) => (
              <button key={e} type="button" onClick={() => setDraft((d) => (d + e).slice(0, CHAT_MAX_LENGTH))}>{e}</button>
            ))}
          </div>
            {field}
          <span className="chat-count" aria-hidden="true">{draft.length}/{CHAT_MAX_LENGTH}</span>
        </form>
      )}
      {!systemOnly && <div className="chat-actions">
        {!open && (
          <button type="button" className="chat-toggle" aria-label={t('Open chat')} title={t('Chat')} onClick={() => setOpen(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 5.5h16v10H9.5L5 19v-3.5H4z" />
            </svg>
          </button>
        )}
        {canVoice && <VoiceMic onSend={sendVoice} onRecording={(on) => signal.set('voice', on ? 'voice' : null)} />}
      </div>}
    </div>
  );
}
