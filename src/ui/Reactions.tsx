import { useEffect, useReducer, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ATTACKS, EMOJI_REACTIONS, PHRASES, VOICE_CLIPS, attackIcon, type AttackKind, type Reaction, type ReactionEvent } from '../game/reactions';
import { THROW_VALUES } from '../game/seedEngine';
import { t } from '../i18n';

/** A clean speaker with sound waves: the voice button's icon. */
export function SpeakerIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" stroke="none" />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18.2 6.5a8 8 0 0 1 0 11" />
    </svg>
  );
}

/** The reactions button on a name card, and the panel it opens: emoji, a number needed, and attacks. */
export function ReactionTray({
  armed,
  onSend,
  onArm,
  direct = false,
}: {
  /** The attack waiting for a target, if any (it is highlighted). */
  armed: AttackKind | null;
  onSend: (reaction: Reaction) => void;
  onArm: (kind: AttackKind) => void;
  /** Two players: an attack goes straight to the opponent, so there is nothing to pick. */
  direct?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  // In fullscreen only the fullscreen element is drawn, so the panel must open inside it, not in the page body.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    document.addEventListener('fullscreenchange', redraw);
    return () => document.removeEventListener('fullscreenchange', redraw);
  }, []);
  useEffect(() => {
    if (!open && !voiceOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setVoiceOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, voiceOpen]);
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <div className="reaction-tray" onClick={stop}>
      <button type="button" className="reaction-toggle" aria-label="Reactions" aria-expanded={open} title="Send a reaction" onClick={() => { setVoiceOpen(false); setOpen((o) => !o); }}>
        {t('React')}
      </button>
      <button type="button" className="voice-toggle" aria-label={t('Voice reactions')} aria-expanded={voiceOpen} title={t('Voice reactions')} onClick={() => { setOpen(false); setVoiceOpen((o) => !o); }}>
        <SpeakerIcon />
      </button>
      {voiceOpen &&
        createPortal(
          <div className="reaction-scrim" onClick={() => setVoiceOpen(false)}>
            <div className="reaction-panel voice-panel" role="group" aria-label={t('Voice reactions')} onClick={(e) => e.stopPropagation()}>
              <div className="voice-list">
                {VOICE_CLIPS.map((clip) => (
                  <button
                    key={clip.id}
                    type="button"
                    className="voice-clip"
                    onClick={() => {
                      onSend({ kind: 'voice', clip: clip.id });
                      setVoiceOpen(false);
                    }}
                  >
                    <SpeakerIcon size={16} />
                    <span>{t(clip.label)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.fullscreenElement ?? document.body,
        )}
      {open &&
        createPortal(
          <>
            <div className="reaction-scrim" onClick={() => setOpen(false)}>
            <div className="reaction-panel" role="group" aria-label="Reactions" onClick={(e) => e.stopPropagation()}>
          <div className="reaction-row">
            {EMOJI_REACTIONS.map((emoji) => (
              <button key={emoji} type="button" className="reaction-emoji" aria-label={`Send ${emoji}`} onClick={() => { onSend({ kind: 'emoji', emoji }); setOpen(false); }}>
                {emoji}
              </button>
            ))}
          </div>
          <div className="reaction-row reaction-need">
            <span className="reaction-label">{t('I need')}</span>
            {THROW_VALUES.map((n) => (
              <button key={n} type="button" className="reaction-num" aria-label={`I need ${n}`} onClick={() => { onSend({ kind: 'need', value: n }); setOpen(false); }}>
                {n}
              </button>
            ))}
          </div>
          <div className="reaction-row reaction-phrases">
            {PHRASES.map((text, index) => (
              <button key={text} type="button" className="reaction-phrase" onClick={() => { onSend({ kind: 'phrase', index }); setOpen(false); }}>
                {t(text)}
              </button>
            ))}
          </div>
          <div className="reaction-row reaction-attacks">
            {ATTACKS.map((a) => (
              <button
                key={a.kind}
                type="button"
                className={`reaction-attack${armed === a.kind ? ' is-armed' : ''}`}
                aria-pressed={armed === a.kind}
                onClick={() => { onArm(a.kind); setOpen(false); }}
              >
                {a.icon} {t(a.label)}
              </button>
            ))}
          </div>
          <p className="reaction-hint">{direct ? t('Attacks fly straight at your opponent.') : t("Attacks fly at another player's name: pick one, then tap the player.")}</p>
        </div>
            </div>
                </>,
          document.fullscreenElement ?? document.body,
        )}
    </div>
  );
}

/** The reactions showing on a name right now (each one leaves after a few seconds). */
export function ReactionBadges({ items }: { items: ReactionEvent[] }) {
  if (items.length === 0) return null;
  return (
    <div className="reaction-badges" aria-live="polite">
      {items.map((item) => {
        const r = item.reaction;
        if (r.kind === 'need') return <span key={item.id} className="rx-need">{t('I need {n}', { n: r.value })}</span>;
        if (r.kind === 'phrase') return <span key={item.id} className="rx-phrase">{t(PHRASES[r.index] ?? '')}</span>;
        if (r.kind === 'emoji') return <span key={item.id} className="rx-emoji">{r.emoji}</span>;
        if (r.kind === 'voice') {
          // Shows who is speaking, and what they said, on their own name.
          const label = VOICE_CLIPS.find((c) => c.id === r.clip)?.label ?? '';
          return (
            <span key={item.id} className="rx-voice">
              <SpeakerIcon size={14} /> {t(label)}
            </span>
          );
        }
        return <span key={item.id} className="rx-emoji">{attackIcon(r.attack)}</span>;
      })}
    </div>
  );
}

/**
 * An attack flying from one name to another, then bursting on arrival. Pure CSS and Web Animations,
 * so it stays light. Where Web Animations are not available it just bursts.
 */
export function AttackFx({ kind, from, to, onDone }: { kind: AttackKind; from: { x: number; y: number }; to: { x: number; y: number }; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const FLY_MS = 650;
  const BURST_MS = 900;

  useEffect(() => {
    const el = ref.current;
    const fly =
      el && typeof el.animate === 'function'
        ? el.animate(
            [
              { transform: `translate(${from.x}px, ${from.y}px) scale(1)` },
              { transform: `translate(${to.x}px, ${to.y}px) scale(1.3)` },
            ],
            { duration: FLY_MS, easing: 'ease-in', fill: 'forwards' },
          )
        : null;
    const t = setTimeout(() => doneRef.current(), FLY_MS + BURST_MS);
    return () => {
      clearTimeout(t);
      fly?.cancel();
    };
  }, [from.x, from.y, to.x, to.y]);

  return (
    <div ref={ref} className={`attack-fx attack-${kind}`} style={{ transform: `translate(${from.x}px, ${from.y}px)` } as CSSProperties} aria-hidden="true">
      <span className="attack-icon">{attackIcon(kind)}</span>
      <span className="attack-burst" style={{ animationDelay: `${FLY_MS}ms` }} />
    </div>
  );
}
