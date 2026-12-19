import { useEffect, useRef } from 'react';

import { t } from '../i18n';
/** The word shown for a kill: 1 is "Kill", 2 in a row "Double kill", and so on. */
export function killWord(streak: number, revenge = false): string {
  if (revenge) return 'Revenge!';
  if (streak <= 1) return 'Kill';
  if (streak === 2) return 'Double kill';
  if (streak === 3) return 'Triple kill';
  if (streak === 4) return 'Quad kill';
  return 'Penta kill';
}

/** Time the word takes to pop up on the cell, then to fly to the killed player's card (ms). */
const POP_MS = 550;
const FLY_MS = 400;

interface KillFxProps {
  word: string;
  /** Screen position (px) of the cell where the kill happened. */
  x: number;
  y: number;
  /** The seat whose card the word flies to: the player who was killed. */
  targetSeat: number;
  /** Called when the word has reached the killed player's card. */
  onDone: () => void;
  /** Doomsday theme: Doom's decree under the word, and the killer's hero (for its own effect). */
  decree?: string;
  hero?: string;
}

/**
 * The kill word: big, red, rough like rust, with no box. It pops up over the cell where the
 * kill happened, then flies to the card of the player who was killed.
 */
export function KillFx({ word, x, y, targetSeat, onDone, decree, hero }: KillFxProps) {
  // A decree needs time to read.
  const popMs = decree ? POP_MS + 650 : POP_MS;
  const ref = useRef<HTMLDivElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Web Animations are not available everywhere (for example in jsdom); then the word just appears.
    const canAnimate = typeof el.animate === 'function';
    const base = 'translate(-50%, -50%)';
    const pop = canAnimate
      ? el.animate(
          [
            { transform: `${base} scale(0.3)`, opacity: 0, offset: 0 },
            { transform: `${base} scale(1.14)`, opacity: 1, offset: decree ? 0.2 : 0.35 },
            { transform: `${base} scale(0.97)`, opacity: 1, offset: decree ? 0.3 : 0.55 },
            { transform: `${base} scale(1)`, opacity: 1, offset: 1 },
          ],
          { duration: popMs, easing: 'ease-out', fill: 'forwards' },
        )
      : null;

    let doneTimer: ReturnType<typeof setTimeout> | undefined;
    const popTimer = setTimeout(() => {
      const card = document.querySelector<HTMLElement>(`[data-seat-card="${targetSeat}"]`);
      const r = card?.getBoundingClientRect();
      const dx = r ? r.left + r.width / 2 - x : 0;
      const dy = r ? r.top + r.height / 2 - y : 0;
      if (canAnimate) {
        el.animate(
          [
            { transform: `${base} scale(1)`, opacity: 1 },
            { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.5)`, opacity: 0.2 },
          ],
          { duration: FLY_MS, easing: 'ease-in', fill: 'forwards' },
        );
      }
      doneTimer = setTimeout(() => doneRef.current(), FLY_MS);
    }, popMs);

    return () => {
      clearTimeout(popTimer);
      clearTimeout(doneTimer);
      pop?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x, y, targetSeat]);

  return (
    <div ref={ref} className={`kill-fx${hero ? ` hero-${hero}` : ''}`} style={{ left: x, top: y }} role="status" aria-live="assertive">
      <svg className="kill-fx-filter" width="0" height="0" aria-hidden="true" focusable="false">
        <filter id="kill-rust" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" result="grain" />
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <span className="kill-fx-word">{t(word)}</span>
      {decree && <span className="kill-fx-decree">{decree}</span>}
    </div>
  );
}
