import { useEffect, useState } from 'react';
import { VIEW } from './boardGeometry';
import { TRAY_SCALE, type SeedLayout } from './throwLayout';

/**
 * The throw, shown on the board. Seven 3D tamarind seeds are tossed: each flips over in the air,
 * so the cream and brown faces both show during the throw. They land on the face the score
 * is decided by, bounce, and move to the top-right tray, where they stay until the next throw.
 *
 * Drawn frame by frame, so each seed follows its own curved path and turns in 3D. The overlay
 * ignores clicks, so coins underneath stay clickable.
 */
export interface ThrowFieldProps {
  seeds: SeedLayout[];
  value: number;
  kind: 'normal' | 'power' | null;
  /** The area the overlay covers, in board units. Defaults to the board itself. */
  viewBox?: string;
}

const FLIGHT_MS = 1860; // time in the air, until landing
const BOUNCE_MS = 340;
const MOVE_START_MS = 2600;
const MOVE_MS = 600;
const END_MS = 3400;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (v: number) => (v < 0.5 ? 2 * v * v : 1 - Math.pow(-2 * v + 2, 2) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Where a seed is, how it is turned, and how big it looks, at time t (ms). */
function seedState(s: SeedLayout, t: number) {
  const lt = t - s.delayMs;
  if (lt <= 0) {
    return { x: s.startX, y: s.startY, turn: 0, scale: 1, sway: 0 };
  }
  const u = clamp01(lt / FLIGHT_MS);
  // Quadratic curve: start, apex, landing.
  const x = (1 - u) * (1 - u) * s.startX + 2 * (1 - u) * u * s.apexX + u * u * s.landX;
  const y = (1 - u) * (1 - u) * s.startY + 2 * (1 - u) * u * s.apexY + u * u * s.landY;
  const turn = s.turn * u;
  // A small wobble while in the air.
  const sway = u < 1 ? Math.sin(lt / 110) * 0.12 : 0;

  let px = x;
  let py = y;
  if (lt > FLIGHT_MS) {
    const b = clamp01((lt - FLIGHT_MS) / BOUNCE_MS);
    const bounce = Math.sin(b * Math.PI) * (1 - b);
    px = s.landX + s.bounceX * bounce;
    py = s.landY + s.bounceY * bounce;
  }
  let scale = 1;
  if (lt > MOVE_START_MS - s.delayMs) {
    const m = easeInOut(clamp01((lt - (MOVE_START_MS - s.delayMs)) / MOVE_MS));
    px = lerp(s.landX, s.trayX, m);
    py = lerp(s.landY, s.trayY, m);
    scale = lerp(1, TRAY_SCALE, m);
  }
  return { x: px, y: py, turn, scale, sway };
}

/** A tamarind seed body: an uneven bean, not a perfect oval. */
function bodyPath(rx: number, ry: number, bend: number): string {
  return `M 0 ${-ry} C ${rx + bend} ${-ry * 0.55} ${rx * 1.02} ${ry * 0.45} 0 ${ry} C ${-rx * 0.98} ${ry * 0.5} ${-rx + bend} ${-ry * 0.5} 0 ${-ry} Z`;
}

/** The rubbed cream face: an irregular patch, offset up and to the left. */
function creamPath(rx: number, ry: number): string {
  const x = -rx * 0.22;
  return `M ${x} ${-ry * 0.62} C ${x + rx * 0.42} ${-ry * 0.5} ${x + rx * 0.5} ${ry * 0.2} ${x + rx * 0.05} ${ry * 0.52} C ${x - rx * 0.46} ${ry * 0.3} ${x - rx * 0.5} ${-ry * 0.42} ${x} ${-ry * 0.62} Z`;
}

/** One seed in 3D: it narrows edge-on as it turns, and shows the face that is toward us. */
function Seed({ s, t }: { s: SeedLayout; t: number }) {
  const st = seedState(s, t);
  const radians = (st.turn * Math.PI) / 180;
  const c = Math.cos(radians);
  const width = Math.max(0.1, Math.abs(c));
  const front = c >= 0;
  const body = bodyPath(s.rx, s.ry, s.bend);
  // Fully opaque on both faces, so the seeds never look faded.
  const shade = 1;
  const edgeWidth = 0.9 / Math.max(width, 0.35);
  return (
    <g transform={`translate(${st.x} ${st.y}) rotate(${s.tilt}) scale(${st.scale * width}, ${st.scale * (1 - Math.abs(st.sway))})`}>
      <g filter="url(#seedGrain)" opacity={shade}>
        {/* Body: glossy, shaded from the light at top left */}
        <path d={body} fill="url(#seedBody)" stroke="#23120a" strokeWidth={edgeWidth} />
        {/* Soft rim light along the top edge */}
        <path d={body} fill="none" stroke="#e9b98a" strokeOpacity={0.18} strokeWidth={1.4} transform="translate(-0.6 -0.8)" />
        {/* Seam running along the seed */}
        <path d={`M ${-s.rx * 0.08} ${-s.ry * 0.78} Q ${s.bend * 1.4} 0 ${-s.rx * 0.08} ${s.ry * 0.76}`} fill="none" stroke="#1d0e05" strokeOpacity={0.4} strokeWidth={0.8} />
        {/* Specular highlight */}
        <ellipse cx={-s.rx * 0.38} cy={-s.ry * 0.5} rx={s.rx * 0.24} ry={s.ry * 0.13} fill="#fff" opacity={0.42} filter="url(#seedSoft)" transform={`rotate(-18 ${-s.rx * 0.38} ${-s.ry * 0.5})`} />
        {front && s.bright && (
          <path d={creamPath(s.rx, s.ry)} fill="url(#seedCream)" opacity={0.96} filter="url(#seedSoft)" />
        )}
      </g>
    </g>
  );
}

export function ThrowField({ seeds, value, kind, viewBox }: ThrowFieldProps) {
  const [t, setT] = useState(() => (reducedMotion() ? END_MS : 0));

  useEffect(() => {
    if (reducedMotion()) {
      setT(END_MS);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      setT(Math.min(elapsed, END_MS));
      if (elapsed < END_MS) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // The toss plays once, when this field is mounted. The screen remounts it (with a new key) for each
    // new throw. Other changes to the seeds (the turn moving on, the board turning) only move them and
    // must not toss them again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const brightCount = seeds.filter((s) => s.bright).length;
  // Shadows under seeds in the air, to make the height read.
  return (
    <svg
      viewBox={viewBox ?? `0 0 ${VIEW} ${VIEW}`}
      className="throw-field"
      role="img"
      aria-label={`Throw ${value}, ${kind ?? 'unknown'} throw. Seeds: ${brightCount} bright, ${seeds.length - brightCount} dark.`}
    >
      <defs>
        <radialGradient id="seedBody" cx="34%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#c08a58" />
          <stop offset="40%" stopColor="#7d4a25" />
          <stop offset="78%" stopColor="#4a2a13" />
          <stop offset="100%" stopColor="#261308" />
        </radialGradient>
        <radialGradient id="seedCream" cx="38%" cy="34%" r="70%">
          <stop offset="0%" stopColor="#fffbea" />
          <stop offset="60%" stopColor="#f2e1b0" />
          <stop offset="100%" stopColor="#d7bb7a" />
        </radialGradient>
        <filter id="seedSoft" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="0.8" />
        </filter>
        {/* Faint grain over the body, so the surface is not a flat colour */}
        <filter id="seedGrain" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="5" result="noise" />
          <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.1  0 0 0 0 0.05  0 0 0 0 0.02  0 0 0 -1.6 0.9" result="speck" />
          <feComposite in="speck" in2="SourceAlpha" operator="in" result="speckIn" />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="speckIn" />
          </feMerge>
        </filter>
      </defs>

      {seeds.map((s, i) => {
        const st = seedState(s, t);
        const height = Math.max(0, s.landY - st.y);
        const inAir = t - s.delayMs < FLIGHT_MS && t >= s.delayMs;
        return inAir ? (
          <ellipse
            key={`shadow-${i}`}
            cx={s.landX}
            cy={s.landY}
            rx={s.rx * 0.9}
            ry={s.ry * 0.5}
            fill="#000"
            filter="url(#seedSoft)"
            opacity={Math.min(0.45, height / 260)}
          />
        ) : null;
      })}

      {seeds.map((s, i) => (
        <Seed key={i} s={s} t={t} />
      ))}

    </svg>
  );
}
