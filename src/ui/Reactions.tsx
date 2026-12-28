import { useEffect, useLayoutEffect, useReducer, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Ico } from './Ico';
import { Collapse } from './Collapse';
import { recordUse, topUsed, useUsage } from '../catalog/mostUsed';
import { ATTACKS, attackIcon, type AttackKind, type Reaction, type ReactionEvent } from '../game/reactions';
import { toggleFavourite, useFavourites, useLoadFavourites } from '../catalog/favourites';
import { FAVOURITE_MAX, type CatalogItem, type CatalogKind } from '../net/catalogTypes';
import { notify } from './toastBus';
import { useSoundOn } from './useSoundOn';
import { gifLoopOf, voiceShowMs } from '../catalog/gifTiming';
import { gifSrc, itemsOf, loadCatalog, useCatalog } from '../catalog/catalogStore';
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

/** A smiley face: the button that opens emojis, phrases and attacks. Drawn as a shape so it looks the same on iPhone and Android. */
export function SmileIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M8 14.2a4.6 4.6 0 0 0 8 0" />
      <circle cx="9" cy="9.7" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="15" cy="9.7" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** A speech bubble with sound bars inside: a spoken message. The voice button's icon. */
export function VoiceIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.55L3 20.5l1.45-4.9A8.5 8.5 0 1 1 21 11.5z" />
      <path d="M8.5 10.5v2M12 8.5v6M15.5 10v3" />
    </svg>
  );
}

/** The star that adds or removes an item from the player's favourites. */
function FavStar({ kind, item }: { kind: CatalogKind; item: CatalogItem }) {
  const { favs } = useFavourites();
  const on = favs[kind].includes(item.id);
  return (
    <button
      type="button"
      className={`fav-star${on ? ' is-on' : ''}`}
      aria-pressed={on}
      aria-label={on ? t('Remove {name} from favourites', { name: item.text }) : t('Add {name} to favourites', { name: item.text })}
      title={on ? t('Remove from favourites') : t('Add to favourites')}
      onClick={(e) => {
        e.stopPropagation();
        void toggleFavourite(kind, item.id).then((r) => {
          if (r === 'full') notify(t('You can keep {n} favourites of each kind. Remove one first.', { n: FAVOURITE_MAX }), 'info');
          else if (r === 'failed') notify(t('Could not save your favourites. Try again.'), 'error');
        });
      }}
    >
      {on ? '★' : '☆'}
    </button>
  );
}

/**
 * One kind of reaction (emojis, phrases or voice clips): the player's favourites first, then the whole list.
 * Each item has a star to add or remove it from the favourites. A guest sees the whole list, with no stars.
 */
function ReactionList({
  kind,
  className,
  render,
  onPick,
}: {
  kind: CatalogKind;
  className: string;
  render: (item: CatalogItem) => React.ReactNode;
  onPick: (item: CatalogItem) => void;
}) {
  const fullList = itemsOf(useCatalog(), kind);
  // Voice reactions: two tabs at the bottom, GIF clips and audio-only clips, each with its own most used.
  const hasTabs = kind === 'voice' && fullList.some((i) => i.gif) && fullList.some((i) => !i.gif);
  const [tab, setTab] = useState<'gif' | 'audio'>('gif');
  const list = hasTabs ? fullList.filter((i) => (tab === 'gif' ? !!i.gif : !i.gif)) : fullList;
  const { favs, signedIn } = useFavourites();
  const used = useUsage();
  const favourites = favs[kind].map((id) => list.find((i) => i.id === id)).filter((i): i is CatalogItem => !!i);
  const frequent = topUsed(used[kind], list.map((i) => i.id)).map((id) => list.find((i) => i.id === id)!);
  const cell = (item: CatalogItem, keyPrefix: string) => (
    <span key={`${keyPrefix}${item.id}`} className={`fav-cell${kind === 'voice' && item.gif ? ' has-gif' : ''}`}>
      <button type="button" className={`${className}${kind === 'voice' && item.gif ? ' has-gif' : ''}`} onClick={() => { recordUse(kind, item.id); onPick(item); }}>
        {kind === 'voice' && item.gif ? (
          <>
            <GifImage src={item.gif} className="clip-gif" />
            <span className="clip-gif-label"><SpeakerIcon size={13} /><ClipName text={t(item.text)} /></span>
          </>
        ) : render(item)}
      </button>
      {signedIn && keyPrefix === 'all-' && <FavStar kind={kind} item={item} />}
    </span>
  );
  // What this player uses most, and their favourites, are pinned at the top and stay in view; only the whole list below scrolls.
  const pinned = (
    <>
      {frequent.length > 0 && (
        <div className="reaction-favs reaction-used" role="group" aria-label={t('Most used')}>
          <span className="reaction-label">{t('Most used')}</span>
          <div className="reaction-row">{frequent.map((item) => cell(item, 'used-'))}</div>
        </div>
      )}
      {signedIn && favourites.length > 0 && (
        <div className="reaction-favs" role="group" aria-label={t('Favourites')}>
          <span className="reaction-label">{t('Favourites')}</span>
          <div className="reaction-row">{favourites.map((item) => cell(item, 'fav-'))}</div>
        </div>
      )}
    </>
  );
  return (
    <div className={`reaction-kind kind-${kind}${hasTabs && tab === 'gif' ? ' is-gif-tab' : ''}`}>
      {frequent.length > 0 || (signedIn && favourites.length > 0) ? <div className="reaction-pinned">{pinned}</div> : null}
      {signedIn && favourites.length === 0 && <p className="reaction-hint">{t('Tap ☆ to keep up to {n} favourites here.', { n: FAVOURITE_MAX })}</p>}
      <div className="reaction-scroll">
        {kind === 'voice' && list.some((i) => i.gif) ? (
          <div className="reaction-row reaction-all reaction-gifs">{list.map((item) => cell(item, 'all-'))}</div>
        ) : (
          <div className="reaction-row reaction-all">{list.map((item) => cell(item, 'all-'))}</div>
        )}
      </div>
      {hasTabs && (
        <div className="reaction-tabs" role="tablist" aria-label={t('Voice reactions')}>
          <button type="button" role="tab" aria-selected={tab === 'gif'} className={tab === 'gif' ? 'is-on' : undefined} onClick={() => setTab('gif')}>{t('GIF')}</button>
          <button type="button" role="tab" aria-selected={tab === 'audio'} className={tab === 'audio' ? 'is-on' : undefined} onClick={() => setTab('audio')}>{t('Audio')}</button>
        </div>
      )}
    </div>
  );
}

/**
 * A clip's name. It is as wide as its words, up to a limit; a longer name scrolls back and forth
 * (and just shows "…" for someone who prefers no motion).
 */
function ClipName({ text }: { text: string }) {
  const box = useRef<HTMLSpanElement | null>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setShift(Math.max(0, Math.ceil(el.scrollWidth - el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);
  return (
    <span ref={box} className={`clip-name${shift > 0 ? ' is-long' : ''}`} style={shift > 0 ? ({ '--shift': `-${shift}px`, '--dur': `${Math.max(3, shift / 22 + 2)}s` } as CSSProperties) : undefined}>
      <span className="clip-name-text">{text}</span>
    </span>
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
  const soundOn = useSoundOn();
  // In fullscreen only the fullscreen element is drawn, so the panel must open inside it, not in the page body.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    document.addEventListener('fullscreenchange', redraw);
    return () => document.removeEventListener('fullscreenchange', redraw);
  }, []);
  // The player's favourites are fetched here, once, and again whenever a panel opens.
  useLoadFavourites(open || voiceOpen);
  // The admin's list may have changed since the game opened.
  useEffect(() => {
    if (open || voiceOpen) void loadCatalog();
  }, [open, voiceOpen]);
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
      <button type="button" className="reaction-toggle" aria-label="Reactions" aria-expanded={open} title={t('React')} onClick={() => { setVoiceOpen(false); setOpen((o) => !o); }}>
        <SmileIcon size={17} />
      </button>
      <button
        type="button"
        className={`voice-toggle${soundOn ? '' : ' is-off'}`}
        aria-label={t('Voice reactions')}
        aria-expanded={voiceOpen}
        aria-disabled={!soundOn}
        title={soundOn ? t('Voice reactions') : t('Sound is off. Turn on sound to use voice reactions.')}
        onClick={() => {
          // With Sound off the clips would be silent: say so instead of opening the list.
          if (!soundOn) { notify(t('Sound is off. Turn on sound to use voice reactions.'), 'info'); return; }
          setOpen(false);
          setVoiceOpen((o) => !o);
        }}
      >
        <VoiceIcon />
      </button>
      {voiceOpen &&
        createPortal(
          <div className="reaction-scrim" onClick={() => setVoiceOpen(false)}>
            <div className="reaction-panel voice-panel" role="group" aria-label={t('Voice reactions')} onClick={(e) => e.stopPropagation()}>
              <button type="button" className="panel-close" aria-label={t('Close')} title={t('Close')} onClick={() => setVoiceOpen(false)}><Ico name="x" size={18} /></button>
              <ReactionList
                kind="voice"
                className="voice-clip"
                render={(item) => (
                  <>
                    <SpeakerIcon size={16} />
                    <ClipName text={t(item.text)} />
                  </>
                )}
                onPick={(item) => {
                  onSend({ kind: 'voice', clip: item.id });
                  setVoiceOpen(false);
                }}
              />
            </div>
          </div>,
          document.fullscreenElement ?? document.body,
        )}
      {open &&
        createPortal(
          <>
            <div className="reaction-scrim" onClick={() => setOpen(false)}>
            <div className="reaction-panel" role="group" aria-label="Reactions" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="panel-close" aria-label={t('Close')} title={t('Close')} onClick={() => setOpen(false)}><Ico name="x" size={18} /></button>
          <div className="reaction-panel-scroll">
          <Collapse level={3} title={t('Emojis')} defaultOpen>
            <ReactionList
              kind="emoji"
              className="reaction-emoji"
              render={(item) => item.text}
              onPick={(item) => {
                onSend({ kind: 'emoji', emoji: item.text });
                setOpen(false);
              }}
            />
          </Collapse>
          <Collapse level={3} title={t('I need')}>
            <div className="reaction-row reaction-need">
              {THROW_VALUES.map((n) => (
                <button key={n} type="button" className="reaction-num" aria-label={`I need ${n}`} onClick={() => { onSend({ kind: 'need', value: n }); setOpen(false); }}>
                  {n}
                </button>
              ))}
            </div>
          </Collapse>
          <Collapse level={3} title={t('Quick phrases')}>
            <ReactionList
              kind="phrase"
              className="reaction-phrase"
              render={(item) => t(item.text)}
              onPick={(item) => {
                onSend({ kind: 'phrase', id: item.id });
                setOpen(false);
              }}
            />
          </Collapse>
          <Collapse level={3} title={t('Attacks')}>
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
          </Collapse>
          </div>
        </div>
            </div>
                </>,
          document.fullscreenElement ?? document.body,
        )}
    </div>
  );
}

/** A phrase on a name: the text comes from the catalog (the admin may have changed it since). */
function PhraseBadge({ id }: { id: string }) {
  const text = useCatalog().find((i) => i.kind === 'phrase' && i.id === id)?.text ?? '';
  return text ? <span className="rx-phrase">{t(text)}</span> : null;
}

/** A GIF from a web link. If it cannot be loaded (a dead link), it quietly shows nothing. */
function GifImage({ src, className, keepLooping = false, still = false }: { src: string; className: string; keepLooping?: boolean; still?: boolean }) {
  const [bad, setBad] = useState(false);
  // Waiting for its sound: the first picture of the GIF, not moving (it is shown grey by the style).
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!still) return;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      const c = canvas.current;
      const ctx = alive && c ? c.getContext('2d') : null;
      if (!c || !ctx) return;
      c.width = img.naturalWidth || 1;
      c.height = img.naturalHeight || 1;
      ctx.drawImage(img, 0, 0);
    };
    img.src = gifSrc(src);
    return () => { alive = false; };
  }, [src, still]);
  // A GIF that plays only once (or a few times) is started again when it ends, so it keeps moving for the whole sound.
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!keepLooping || typeof fetch !== 'function') return;
    let stop = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    void fetch(gifSrc(src)).then((r) => (r.ok ? r.arrayBuffer() : null)).then((buf) => {
      const loop = buf ? gifLoopOf(new Uint8Array(buf)) : null;
      if (stop || !loop || loop.loops === 0) return;
      timer = setInterval(() => setRun((n) => n + 1), Math.max(300, loop.passMs * loop.loops));
    }).catch(() => {});
    return () => { stop = true; if (timer) clearInterval(timer); };
  }, [src, keepLooping]);
  if (bad) return <span className={`${className} is-missing`} aria-hidden="true" />;
  if (still) return <canvas ref={canvas} className={`${className} is-still`} aria-hidden="true" />;
  return <img key={run} className={className} src={gifSrc(src)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBad(true)} />;
}

/** Shows who is speaking, and what they said, on their own name. A clip with a GIF plays the GIF in a small box beside it. */
function VoiceBadge({ id, waiting = false }: { id: string; waiting?: boolean }) {
  const item = useCatalog().find((i) => i.kind === 'voice' && i.id === id);
  const label = item?.text ?? '';
  return (
    <span className={`rx-voice${item?.gif ? ' has-gif' : ''}${waiting ? ' is-waiting' : ''}`} style={item?.gif ? ({ '--gif-show': `${voiceShowMs(item)}ms` } as CSSProperties) : undefined}>
      {item?.gif && <GifImage src={item.gif} className="rx-gif" keepLooping={!waiting} still={waiting} />}
      {item?.gif ? <span className="sr-only">{t(label)}</span> : <span className="rx-voice-text"><SpeakerIcon size={14} /> {t(label)}</span>}
    </span>
  );
}

/** The reactions showing on a name right now (each one leaves after a few seconds). */
export function ReactionBadges({ items, waiting }: { items: ReactionEvent[]; waiting?: Set<number> }) {
  if (items.length === 0) return null;
  return (
    <div className="reaction-badges" aria-live="polite">
      {items.map((item) => {
        const r = item.reaction;
        if (r.kind === 'need') return <span key={item.id} className="rx-need">{t('I need {n}', { n: r.value })}</span>;
        if (r.kind === 'phrase') return <PhraseBadge key={item.id} id={r.id} />;
        if (r.kind === 'emoji') return <span key={item.id} className="rx-emoji">{r.emoji}</span>;
        if (r.kind === 'voice') return <VoiceBadge key={item.id} id={r.clip} waiting={waiting?.has(item.id)} />;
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
