import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Ico } from './Ico';
import { notify } from './toastBus';
import { t } from '../i18n';
import { VOICE_MAX_MS, type VoiceNote } from '../net/chat';
import { VoiceRecorder, base64ToBlob, problemOf, voicePlayer, voiceSupported } from './voiceAudio';

/** Slide this far to the left while holding and the note is thrown away. */
const CANCEL_PX = 70;
const BARS = 14;

const clock = (ms: number) => `0:${String(Math.min(99, Math.round(ms / 1000))).padStart(2, '0')}`;

/** Said once per kind of problem, so a person pressing again is not scolded in a loop. */
function explain(problem: ReturnType<typeof problemOf>): void {
  const text = problem === 'blocked' ? t('The microphone is blocked. Allow it in your browser settings to send voice messages.')
    : problem === 'nomic' ? t('No microphone was found.')
    : problem === 'busy' ? t('The microphone is being used by another app.')
    : problem === 'insecure' ? t('Voice messages need a secure (https) page.')
    : t('Voice messages are not available here.');
  notify(text, 'error');
}

/**
 * The microphone button, Snapchat style: press and hold to record (up to 10 seconds), let go to send,
 * slide to the left to cancel. From the keyboard: Enter or Space starts, again sends, Escape cancels.
 * While recording it shows a timer, live level bars and a ring that fills up to the 10 second limit.
 */
export function VoiceMic({ onSend, onRecording }: { onSend: (note: VoiceNote) => void; /** Tells the room "speaking…" while the mic is held. */ onRecording?: (on: boolean) => void }) {
  const [phase, setPhase] = useState<'idle' | 'rec'>('idle');
  const [cancelling, setCancelling] = useState(false);
  const [ms, setMs] = useState(0);
  const [level, setLevel] = useState(0);
  const rec = useRef<VoiceRecorder | null>(null);
  const startX = useRef(0);
  const pointer = useRef<number | null>(null);
  const cancelRef = useRef(false);
  const timer = useRef(0);
  const sendRef = useRef(onSend);
  sendRef.current = onSend;

  const recordingRef = useRef(onRecording);
  recordingRef.current = onRecording;
  useEffect(() => {
    recordingRef.current?.(phase === 'rec');
    return () => recordingRef.current?.(false);
  }, [phase]);

  const stopTimer = () => { window.clearInterval(timer.current); timer.current = 0; };

  const end = async (send: boolean) => {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    stopTimer();
    setPhase('idle'); setCancelling(false); setMs(0); setLevel(0);
    if (!send) { r.cancel(); return; }
    const note = await r.finish().catch(() => null);
    if (note) sendRef.current(note);
    else notify(t('Hold the mic and speak. Notes shorter than half a second are not sent.'), 'info');
  };

  const begin = async () => {
    if (rec.current) return;
    if (!voiceSupported()) { explain(window.isSecureContext === false ? 'insecure' : 'failed'); return; }
    cancelRef.current = false;
    const r = new VoiceRecorder({ onLevel: setLevel, onLimit: () => { void end(true); } });
    rec.current = r;
    setPhase('rec');
    try {
      await r.start();
    } catch (e) {
      if (rec.current === r) { rec.current = null; stopTimer(); setPhase('idle'); setCancelling(false); r.cancel(); explain(problemOf(e)); }
      return;
    }
    if (rec.current !== r) { r.cancel(); return; } // let go while the permission box was open
    stopTimer();
    timer.current = window.setInterval(() => setMs(Math.min(VOICE_MAX_MS, r.elapsed())), 100);
  };

  // Anything that takes the person away from the button throws the note away: the page hides, the window loses focus, the chat closes.
  useEffect(() => {
    const drop = () => { void end(false); };
    const hidden = () => { if (document.hidden) drop(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('blur', drop);
    window.addEventListener('pagehide', drop);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('blur', drop);
      window.removeEventListener('pagehide', drop);
      drop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const down = (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    voicePlayer.unlock();
    pointer.current = e.pointerId;
    startX.current = e.clientX;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not supported */ }
    void begin();
  };
  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    if (pointer.current !== e.pointerId || !rec.current) return;
    const slid = startX.current - e.clientX > CANCEL_PX;
    cancelRef.current = slid;
    setCancelling(slid);
  };
  const up = (e: RPointerEvent<HTMLButtonElement>) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    void end(!cancelRef.current);
  };
  const lost = (e: RPointerEvent<HTMLButtonElement>) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    void end(false);
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape' && rec.current) { e.preventDefault(); e.stopPropagation(); void end(false); }
    else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
      e.preventDefault();
      if (rec.current) void end(true); else void begin();
    }
  };

  const recording = phase === 'rec';
  const left = Math.max(0, VOICE_MAX_MS - ms);
  return (
    <>
      {recording && (
        <div className={`voice-rec${cancelling ? ' is-cancel' : ''}`} role="status" aria-live="polite">
          <i className="voice-dot" aria-hidden="true" />
          <span className="voice-time">{clock(ms)}</span>
          <span className="voice-meter" aria-hidden="true">
            {Array.from({ length: BARS }, (_, i) => (
              <b key={i} style={{ transform: `scaleY(${Math.max(0.15, Math.min(1, level * (0.55 + 0.45 * Math.sin(i * 1.7 + ms / 140))))})` }} />
            ))}
          </span>
          <span className="voice-hint">{cancelling ? t('Release to cancel') : ms >= VOICE_MAX_MS - 3000 ? t('{n}s left', { n: Math.ceil(left / 1000) }) : `‹ ${t('Slide to cancel')}`}</span>
        </div>
      )}
      <button
        type="button"
        className={`voice-mic${recording ? ' is-rec' : ''}${cancelling ? ' is-cancel' : ''}`}
        style={recording ? ({ '--p': Math.min(1, ms / VOICE_MAX_MS) } as React.CSSProperties) : undefined}
        aria-label={recording ? t('Recording. Release to send.') : t('Hold to record a voice message')}
        title={t('Hold to record a voice message')}
        aria-pressed={recording}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={lost}
        onLostPointerCapture={lost}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={key}
      >
        <Ico name="mic" size={20} />
      </button>
    </>
  );
}

/**
 * A voice note on screen: a microphone badge, bars that fill as it plays, its length.
 * An incoming note plays by itself (after a chime); `onEnded(true)` tells the chat to clear it a second later.
 * If the browser or the Sound switch stops it playing by itself, the play button is there.
 */
export function VoiceBubble({ id, name, note, autoplay = false, onEnded }: { id: string; name: string; note: VoiceNote; autoplay?: boolean; onEnded?: (ok: boolean) => void }) {
  // Made and revoked inside the effect (not in render), so a re-run of the effect never leaves a revoked address behind.
  const [url, setUrl] = useState<string | null>(null);
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;
  const autoplayRef = useRef(autoplay);
  useEffect(() => {
    const made = URL.createObjectURL(base64ToBlob(note.data, note.mime.split(';')[0]));
    setUrl(made);
    if (autoplayRef.current) voicePlayer.autoplay(id, made, note.ms, (ok) => endedRef.current?.(ok));
    return () => { voicePlayer.release(id); URL.revokeObjectURL(made); setUrl(null); };
  }, [id, note]);
  const play = useSyncExternalStore(voicePlayer.subscribe, voicePlayer.snapshot, voicePlayer.snapshot);
  const mine = play.id === id;
  const playing = mine && play.playing;
  const can = useMemo(() => voicePlayer.canPlay(note.mime), [note.mime]);
  // Bars drawn from the note itself, so each note looks its own (cheap and steady between renders).
  const heights = useMemo(() => Array.from({ length: 22 }, (_, i) => 0.3 + 0.7 * Math.abs(Math.sin((note.data.charCodeAt((i * 7) % note.data.length) || 60) * 0.37 + i))), [note]);
  const shown = mine ? play.progress : 0;
  return (
    <div className={`chat-bubble voice-bubble${playing ? ' is-playing' : ''}`}>
      <button type="button" className="voice-play" disabled={!can || !url} aria-label={playing ? t('Pause voice message') : t('Play voice message')} title={can ? undefined : t('This device cannot play this voice message.')} onClick={() => { if (url) { voicePlayer.unlock(); voicePlayer.toggle(id, url, note.ms, (ok) => endedRef.current?.(ok)); } }}>
        <Ico name={playing ? 'pause' : 'play'} size={16} />
      </button>
      <span className="voice-body">
        <span className="chat-name"><Ico name="mic" size={11} /> {name}</span>
        <span className="voice-wave" aria-hidden="true">
          {heights.map((h, i) => <b key={i} className={i / heights.length < shown ? 'on' : ''} style={{ height: `${Math.round(h * 100)}%` }} />)}
        </span>
      </span>
      <span className="voice-len">{clock(note.ms)}</span>
    </div>
  );
}
