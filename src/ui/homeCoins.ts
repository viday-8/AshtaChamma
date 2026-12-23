import { useEffect, useRef, type RefObject } from 'react';

/**
 * The coins on the home screen: they wander the chalk grid on their own, walk along its lines towards wherever you point or
 * tap (slowly; the first to arrive wins), and then scatter away quickly. They never leave the grid lines.
 */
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

/** The grid has 8 lines each way, 40 units apart. A coin always stands on a crossing or walks along a line between two. */
export const CELL = 40;
export const LINES = 8;
export interface Node { gx: number; gy: number }

export const nodePos = (n: Node): Pt => ({ x: GRID.min + n.gx * CELL, y: GRID.min + n.gy * CELL });
const clampN = (v: number) => Math.max(0, Math.min(LINES - 1, v));
/** The crossing nearest to a point. */
export const nodeOf = (p: Pt): Node => ({ gx: clampN(Math.round((p.x - GRID.min) / CELL)), gy: clampN(Math.round((p.y - GRID.min) / CELL)) });
const same = (a: Node, b: Node) => a.gx === b.gx && a.gy === b.gy;

/** One step along a line towards a crossing. `xFirst` picks which way the coin prefers to go when both are possible. */
export function stepCell(from: Node, to: Node, xFirst: boolean): Node {
  const dx = Math.sign(to.gx - from.gx);
  const dy = Math.sign(to.gy - from.gy);
  if (dx !== 0 && (xFirst || dy === 0)) return { gx: from.gx + dx, gy: from.gy };
  if (dy !== 0) return { gx: from.gx, gy: from.gy + dy };
  return from;
}

/** One step along a line that takes the coin further from a crossing (and keeps it inside the grid). `r` is a random number from 0 to 1. */
export function fleeCell(from: Node, away: Node, r: number): Node {
  const options: Node[] = [
    { gx: from.gx + 1, gy: from.gy }, { gx: from.gx - 1, gy: from.gy },
    { gx: from.gx, gy: from.gy + 1 }, { gx: from.gx, gy: from.gy - 1 },
  ].filter((n) => n.gx >= 0 && n.gx < LINES && n.gy >= 0 && n.gy < LINES);
  const dist = (n: Node) => Math.abs(n.gx - away.gx) + Math.abs(n.gy - away.gy);
  const best = Math.max(...options.map(dist));
  const far = options.filter((n) => dist(n) === best);
  return far[Math.floor(r * far.length) % far.length];
}

/** A random neighbouring crossing, not going straight back where it came from unless it has to. */
export function wanderCell(from: Node, back: Node | null, r: number): Node {
  const options: Node[] = [
    { gx: from.gx + 1, gy: from.gy }, { gx: from.gx - 1, gy: from.gy },
    { gx: from.gx, gy: from.gy + 1 }, { gx: from.gx, gy: from.gy - 1 },
  ].filter((n) => n.gx >= 0 && n.gx < LINES && n.gy >= 0 && n.gy < LINES);
  const ahead = options.filter((n) => !back || !same(n, back));
  const pool = ahead.length ? ahead : options;
  return pool[Math.floor(r * pool.length) % pool.length];
}

const NAMES = ['Red', 'Blue', 'Green', 'Gold'];
const interactive = (el: EventTarget | null): boolean => el instanceof Element && !!el.closest('button, a, input, select, textarea, label, [role="button"], [role="dialog"], [role="menu"], nav, .overlay');
/** Any pop-up open on the page: the coins ignore the pointer while one is. */
const popupOpen = (): boolean => typeof document !== 'undefined' && !!document.querySelector('[role="dialog"], .overlay, .home-menu, .account-menu');

const SPEED = { wander: 26, follow: 46, flee: 150 };

interface Coin {
  at: Node;
  to: Node | null;
  back: Node | null;
  pos: Pt;
  xFirst: boolean;
}

/**
 * Drives the coins (circles) and the win label inside the home picture. Does nothing for people who asked their device
 * for less motion.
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

    // Each coin starts on the crossing nearest to where it is drawn.
    const coins: Coin[] = circles.map((c) => {
      const at = nodeOf({ x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')) });
      return { at, to: null, back: null, pos: nodePos(at), xFirst: Math.random() < 0.5 };
    });
    circles.forEach((c) => { c.style.animation = 'none'; });

    let target: Node | null = null;
    let phase: 'wander' | 'follow' | 'celebrate' | 'flee' = 'wander';
    let timer = 0; // time left in the celebration or the scatter (ms)
    let winner = -1;
    let lastCheck = 0;
    let blocked = false;
    let last = performance.now();
    let raf = 0;

    const dim = (on: boolean) => circles.forEach((c) => { c.style.opacity = on ? '0.9' : ''; });
    const reset = () => {
      winner = -1;
      if (text) text.style.opacity = '0';
      circles.forEach((c) => c.setAttribute('r', '9'));
    };

    const setTarget = (e: PointerEvent) => {
      if (blocked || phase === 'celebrate' || phase === 'flee' || interactive(e.target) || popupOpen()) return;
      const r = root.getBoundingClientRect();
      const p = toViewBox(e.clientX, e.clientY, r.width, r.height);
      if (!inGrid(p)) {
        if (e.pointerType === 'mouse' && phase === 'follow') { phase = 'wander'; target = null; dim(false); }
        return;
      }
      target = nodeOf(p);
      if (phase !== 'follow') { phase = 'follow'; dim(true); }
    };
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse' || e.buttons) setTarget(e); };
    const onLeave = () => { if (phase === 'follow') { phase = 'wander'; target = null; dim(false); } };

    const plan = (c: Coin) => {
      if (phase === 'follow' && target) c.to = same(c.at, target) ? null : stepCell(c.at, target, c.xFirst);
      else if (phase === 'flee' && target) c.to = fleeCell(c.at, target, Math.random());
      else c.to = wanderCell(c.at, c.back, Math.random());
    };

    const frame = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      if (now - lastCheck > 150) { lastCheck = now; blocked = popupOpen(); if (blocked && phase === 'follow') { phase = 'wander'; target = null; dim(false); } }
      if (timer > 0) {
        timer -= dt;
        if (timer <= 0) {
          if (phase === 'celebrate') { reset(); phase = 'flee'; timer = 2200; }
          else if (phase === 'flee') { phase = 'wander'; target = null; dim(false); }
        }
      }
      const speed = phase === 'flee' ? SPEED.flee : phase === 'follow' || phase === 'celebrate' ? SPEED.follow : SPEED.wander;
      coins.forEach((c, i) => {
        let budget = (speed * dt) / 1000;
        // Walk along the line to the next crossing; at a crossing, choose the next step.
        for (let guard = 0; budget > 0 && guard < 4; guard += 1) {
          if (!c.to) plan(c);
          if (!c.to) break;
          const goal = nodePos(c.to);
          const { pos, arrived } = stepToward(c.pos, goal, budget);
          budget -= Math.hypot(pos.x - c.pos.x, pos.y - c.pos.y);
          c.pos = pos;
          if (!arrived) break;
          c.back = c.at;
          c.at = c.to;
          c.to = null;
          if (phase === 'follow' && target && same(c.at, target) && winner < 0) {
            winner = i;
            phase = 'celebrate';
            timer = 1500;
            circles[i].setAttribute('r', '13');
            circles[i].style.opacity = '1';
            if (text) {
              const p = nodePos(target);
              text.textContent = `🏆 ${labelRef.current(NAMES[i % NAMES.length])}`;
              text.setAttribute('x', String(Math.min(300, Math.max(100, p.x))));
              text.setAttribute('y', String(Math.max(80, p.y - 22)));
              text.style.opacity = '1';
            }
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
