import { useEffect, useId, useRef, useState } from 'react';
import { BADGES } from '../game/badges';
import type { BadgeId } from '../game/types';
import { t } from '../i18n';

/**
 * One star for a badge. Hovering with a mouse, keyboard focus, or a tap (phone and tablet) shows a small note saying
 * what it was for; tapping elsewhere or pressing Escape closes it.
 */
function BadgeStar({ id }: { id: BadgeId }) {
  // Shown while a mouse is over it, while it has keyboard focus, or once it has been tapped (until tapped again or dismissed).
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || focus || pinned;
  const tipId = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const info = BADGES[id];

  useEffect(() => {
    if (!open) return;
    const close = () => {
      setPinned(false);
      setHover(false);
      setFocus(false);
    };
    const away = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <span className="badge-star-wrap" ref={wrap} onPointerEnter={(e) => e.pointerType !== 'touch' && e.pointerType !== 'pen' && setHover(true)}
      onPointerLeave={() => setHover(false)}
    >
      <button
        type="button"
        className={`badge-star badge-${id}`}
        aria-label={`${t(info.title)}: ${t(info.description)}`}
        aria-describedby={open ? tipId : undefined}
        aria-expanded={open}
        onClick={() => setPinned((p) => !p)}
        onFocus={(e) => setFocus(e.currentTarget.matches(':focus-visible'))}
        onBlur={() => setFocus(false)}
      >
        <span aria-hidden="true">★</span>
      </button>
      {open && (
        <span role="tooltip" id={tipId} className="badge-tip">
          <strong>{t(info.title)}</strong>
          {t(info.description)}
        </span>
      )}
    </span>
  );
}

/** A row of stars, one for each badge a player earned. Nothing is drawn for a player with none. */
export function BadgeStars({ badges }: { badges: BadgeId[] | undefined }) {
  if (!badges || badges.length === 0) return null;
  return (
    <span className="badge-stars" role="group" aria-label={t('{n} badges', { n: badges.length })}>
      {badges.map((id) => (
        <BadgeStar key={id} id={id} />
      ))}
    </span>
  );
}
