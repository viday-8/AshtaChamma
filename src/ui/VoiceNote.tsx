import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Ico } from './Ico';
import { notify } from './toastBus';
import { t } from '../i18n';
import { VOICE_MAX_MS, type VoiceNote } from '../net/chat';
import { useSoundOn } from './useSoundOn';
import { VoiceRecorder, base64ToBlob, problemOf, voicePlayer, voiceSupported } from './voiceAudio';

/** Slide this far up while holding and the note is thrown away (the button sits at the left edge, so up, not left). */
const CANCEL_PX = 60;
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
 * slide up to cancel. From the keyboard: Enter or Space starts, again sends, Escape cancels.
 * While recording it shows a timer, live level bars and a ring that fills up to the 10 second limit.
 */
export function VoiceMic({ onSend, onRecording }: { onSend: (note: VoiceNote) => void; /** Tells the room "speaking…" while the mic is held. */ onRecording?: (on: boolean) => void }) {
  const [phase, setPhase] = useState<'idle' | 'rec'>('idle');
  const [cancelling, setCancelling] = useState(false);
  const [ms, setMs] = useState(0);
  const [level, setLevel] = useState(0);
  const rec = useRef<VoiceRecorder | null>(null);
  const startY = useRef(0);
  const pointer = useRef<number | null>(null);
  const cancelRef = useRef(false);
  const timer = useRef(0);
  const soundOn = useSoundOn();
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;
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
    // With Sound off nobody hears voice messages (and you would not hear theirs): say so instead of recording.
    if (!soundRef.current) { notify(t('Sound is off. Turn on sound to send voice messages.'), 'info'); return; }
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
    startY.current = e.clientY;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not supported */ }
    void begin();
  };
  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    if (pointer.current !== e.pointerId || !rec.current) return;
    const slid = startY.current - e.clientY > CANCEL_PX;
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
          <span className="voice-hint">{cancelling ? t('Release to cancel') : ms >= VOICE_MAX_MS - 3000 ? t('{n}s left', { n: Math.ceil(left / 1000) }) : `↑ ${t('Slide up to cancel')}`}</span>
        </div>
      )}
      <button
        type="button"
        className={`voice-mic${recording ? ' is-rec' : ''}${cancelling ? ' is-cancel' : ''}${soundOn ? '' : ' is-off'}`}
        aria-disabled={!soundOn}
        style={recording ? ({ '--p': Math.min(1, ms / VOICE_MAX_MS) } as React.CSSProperties) : undefined}
        aria-label={recording ? t('Recording. Release to send.') : t('Hold to record a voice message')}
        title={soundOn ? t('Hold to record a voice message') : t('Sound is off. Turn on sound to send voice messages.')}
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
 * A voice note on screen. It plays by itself the moment it arrives (after a chime) and cannot be stopped or replayed:
 * there is no button, only the bars filling as it plays. A second after it ends the chat clears it.
 */
export function VoiceBubble({ id, name, note, autoplay = false, onEnded }: { id: string; name: string; note: VoiceNote; autoplay?: boolean; onEnded?: (ok: boolean) => void }) {
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;
  const autoplayRef = useRef(autoplay);
  // The audio address is made and revoked inside the effect (not in render), so a re-run of the effect never leaves a revoked address behind.
  useEffect(() => {
    const made = URL.createObjectURL(base64ToBlob(note.data, note.mime.split(';')[0]));
    if (autoplayRef.current) voicePlayer.autoplay(id, made, note.ms, (ok) => endedRef.current?.(ok));
    // A note that was queued frees its own address (when it has played, or is dropped); one never queued is freed here.
    return () => { voicePlayer.release(id); if (!autoplayRef.current) URL.revokeObjectURL(made); };
  }, [id, note]);
  const play = useSyncExternalStore(voicePlayer.subscribe, voicePlayer.snapshot, voicePlayer.snapshot);
  const playing = play.id === id && play.playing;
  // Bars drawn from the note itself, so each note looks its own (cheap and steady between renders).
  const heights = useMemo(() => Array.from({ length: 22 }, (_, i) => 0.3 + 0.7 * Math.abs(Math.sin((note.data.charCodeAt((i * 7) % note.data.length) || 60) * 0.37 + i))), [note]);
  const shown = play.id === id ? play.progress : 0;
  return (
    <div className={`chat-bubble voice-bubble${playing ? ' is-playing' : ''}`} role="status" aria-label={t('{name} sent a voice message', { name })}>
      <span className="voice-badge" aria-hidden="true"><Ico name="mic" size={16} /></span>
      <span className="voice-body">
        <span className="chat-name">{name}</span>
        <span className="voice-wave" aria-hidden="true">
          {heights.map((h, i) => <b key={i} className={i / heights.length < shown ? 'on' : ''} style={{ height: `${Math.round(h * 100)}%` }} />)}
        </span>
      </span>
      <span className="voice-len">{clock(note.ms)}</span>
    </div>
  );
}
