import { useEffect, useRef, type RefObject } from 'react';

/** The coins on the home screen: they wander on their own, and rush to wherever you point or tap on the grid. First there wins. */
export interface Pt { x: number; y: number }

/** The chalk grid, in the picture's own 400 x 400 units. */
export const GRID = { min: 60, max: 340 };
const VIEW = 400;

/** Where a point on the screen falls in the picture (which is scaled to cover the screen, like "slice"). */
export function toViewBox(clientX: number, clientY: number, width: number, height: number): Pt {
  const scale = Math.max(width / VIEW, height / VIEW);
  return { x: (clientX - (width - VIEW * scale) / 2) / scale, y: (clientY - (height - VIEW * scale) / 2) / scale };
}

export const inGrid = (p: Pt): boolean => p.x >= GRID.min && p.x <= GRID.max && p.y >= GRID.min && p.y <= GRID.max;

/** Moves a point towards another by at most `dist`. */
export function stepToward(from: Pt, to: Pt, dist: number): { pos: Pt; arrived: boolean } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy);
  if (d <= dist) return { pos: { ...to }, arrived: true };
  return { pos: { x: from.x + (dx / d) * dist, y: from.y + (dy / d) * dist }, arrived: false };
}

const NAMES = ['Red', 'Blue', 'Green', 'Gold'];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const interactive = (el: EventTarget | null): boolean => el instanceof Element && !!el.closest('button, a, input, select, textarea, label, [role="button"], [role="dialog"], nav');

interface CoinState { pos: Pt; way: Pt; speed: number }

/**
 * Drives the coins (circles) and the win label inside the home picture. `names` turns a colour name into the label.
 * Does nothing for people who asked their device for less motion.
 */
export function useChaseCoins(svg: RefObject<SVGSVGElement | null>, label: (colour: string) => string): void {
  const labelRef = useRef(label);
  labelRef.current = label;
  useEffect(() => {
    const root = svg.current;
    if (!root || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const circles = [...root.querySelectorAll<SVGCircleElement>('circle.wander')];
    const text = root.querySelector<SVGTextElement>('text.home-win');
    if (circles.length === 0) return;

    const coins: CoinState[] = circles.map((c) => {
      const pos = { x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')) };
      return { pos, way: { x: rand(GRID.min, GRID.max), y: rand(GRID.min, GRID.max) }, speed: rand(12, 22) };
    });
    circles.forEach((c) => { c.style.animation = 'none'; });

    let target: Pt | null = null;
    let celebrating = 0; // time left in the celebration (ms)
    let winner = -1;
    let pause = 0; // after a win, a new target is ignored for a moment
    let last = performance.now();
    let raf = 0;

    const clear = () => {
      target = null;
      winner = -1;
      if (text) text.style.opacity = '0';
      circles.forEach((c) => { c.setAttribute('r', '9'); c.style.opacity = ''; });
    };

    const setTarget = (e: PointerEvent) => {
      if (celebrating > 0 || pause > 0 || interactive(e.target)) return;
      const r = root.getBoundingClientRect();
      const p = toViewBox(e.clientX, e.clientY, r.width, r.height);
      if (!inGrid(p)) { if (e.pointerType === 'mouse' && target) { target = null; circles.forEach((c) => { c.style.opacity = ''; }); } return; }
      if (!target) { coins.forEach((c) => { c.speed = rand(70, 130); }); circles.forEach((c) => { c.style.opacity = '0.9'; }); }
      target = p;
    };
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse' || e.buttons) setTarget(e); };
    const onLeave = () => { if (celebrating <= 0) { target = null; circles.forEach((c) => { c.style.opacity = ''; }); } };

    const frame = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      pause = Math.max(0, pause - dt);
      if (celebrating > 0) {
        celebrating -= dt;
        if (celebrating <= 0) { clear(); pause = 350; }
      }
      coins.forEach((c, i) => {
        const goal = target ?? c.way;
        const { pos, arrived } = stepToward(c.pos, goal, (c.speed * dt) / 1000);
        c.pos = pos;
        if (arrived && !target) { c.way = { x: rand(GRID.min, GRID.max), y: rand(GRID.min, GRID.max) }; c.speed = rand(12, 22); }
        if (arrived && target && winner < 0 && celebrating <= 0) {
          winner = i;
          celebrating = 1500;
          circles[i].setAttribute('r', '13');
          circles[i].style.opacity = '1';
          if (text) {
            text.textContent = `🏆 ${labelRef.current(NAMES[i % NAMES.length])}`;
            text.setAttribute('x', String(Math.min(300, Math.max(100, target.x))));
            text.setAttribute('y', String(Math.max(80, target.y - 22)));
            text.style.opacity = '1';
          }
        }
        circles[i].setAttribute('cx', c.pos.x.toFixed(1));
        circles[i].setAttribute('cy', c.pos.y.toFixed(1));
      });
      raf = requestAnimationFrame(frame);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', setTarget, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', setTarget);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      circles.forEach((c) => { c.style.animation = ''; });
    };
  }, [svg]);
}
