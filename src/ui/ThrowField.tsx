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

const FLIGHT_MS = 900; // time in the air, until landing
const BOUNCE_MS = 200;
const MOVE_START_MS = 1300;
const MOVE_MS = 350;
const END_MS = 1700;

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
  const sway = u < 1 ? Math.sin(lt / 60) * 0.12 : 0;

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
  // No SVG filters here: they are re-run on every frame of the toss, which made the page heavy.
  const edgeWidth = 0.9 / Math.max(width, 0.35);
  // Fine speckles and grain marks, placed from the seed's own numbers so each seed is a little different (and stays the same every frame).
  const k = Math.abs(s.tilt) + s.bend * 7 + s.rx;
  const spots = [0, 1, 2, 3, 4, 5].map((n) => ({
    x: Math.sin(k * (n + 1.3)) * s.rx * 0.55,
    y: Math.cos(k * (n + 2.1)) * s.ry * 0.6,
    r: 0.35 + ((n * 7 + Math.round(k)) % 4) * 0.12,
    light: n % 2 === 0,
  }));
  return (
    <g transform={`translate(${st.x} ${st.y}) rotate(${s.tilt}) scale(${st.scale * width}, ${st.scale * (1 - Math.abs(st.sway))})`}>
      {/* Thickness: the seed's edge, seen a little below the face (it shows more as the seed turns on its side) */}
      <path d={body} fill="url(#seedEdge)" transform={`translate(${front ? 0.5 : -0.5} 1.5)`} />
      {/* Body: polished mahogany, shaded from the light at top left */}
      <path d={body} fill="url(#seedBody)" stroke="#1d0e05" strokeWidth={edgeWidth} />
      {/* The dark face: speckles and the raised oval ring every tamarind seed carries (hidden under the cream patch when it shows) */}
      {!(front && s.bright) && (
        <>
          {spots.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={p.r} fill={p.light ? '#c9926a' : '#1a0b04'} opacity={p.light ? 0.16 : 0.3} />
          ))}
          <path d={bodyPath(s.rx * 0.62, s.ry * 0.66, s.bend * 0.6)} fill="#000" fillOpacity={0.1} stroke="#e0a878" strokeOpacity={0.28} strokeWidth={0.7} transform={`translate(${-s.rx * 0.04} ${s.ry * 0.02})`} />
          <path d={bodyPath(s.rx * 0.62, s.ry * 0.66, s.bend * 0.6)} fill="none" stroke="#000" strokeOpacity={0.3} strokeWidth={0.6} transform={`translate(${s.rx * 0.03} ${s.ry * 0.05})`} />
        </>
      )}
      {/* Soft rim light along the top edge */}
      <path d={body} fill="none" stroke="#e9b98a" strokeOpacity={0.22} strokeWidth={1.4} transform="translate(-0.6 -0.8)" />
      {/* Seam running along the seed */}
      <path d={`M ${-s.rx * 0.08} ${-s.ry * 0.78} Q ${s.bend * 1.4} 0 ${-s.rx * 0.08} ${s.ry * 0.76}`} fill="none" stroke="#1d0e05" strokeOpacity={0.35} strokeWidth={0.7} />
      {/* Where the seed was joined to its pod: a small dark scar at the pointed end */}
      <ellipse cx={0} cy={-s.ry * 0.9} rx={s.rx * 0.14} ry={s.ry * 0.07} fill="#120802" opacity={0.55} />
      {front && s.bright && (
        <>
          {/* The rubbed cream face: a pale patch with a worn brown edge and fine grain */}
          <path d={creamPath(s.rx, s.ry)} fill="url(#seedCream)" stroke="#8a5a2c" strokeOpacity={0.55} strokeWidth={0.8} />
          <path d={creamPath(s.rx * 0.8, s.ry * 0.8)} fill="none" stroke="#fff8dc" strokeOpacity={0.45} strokeWidth={0.5} transform={`translate(${-s.rx * 0.05} ${-s.ry * 0.03})`} />
          <path d={`M ${-s.rx * 0.45} ${-s.ry * 0.1} q ${s.rx * 0.3} ${-s.ry * 0.12} ${s.rx * 0.55} ${s.ry * 0.02} M ${-s.rx * 0.4} ${s.ry * 0.2} q ${s.rx * 0.3} ${s.ry * 0.1} ${s.rx * 0.5} 0`} fill="none" stroke="#a37a3c" strokeOpacity={0.25} strokeWidth={0.45} strokeLinecap="round" />
        </>
      )}
      {/* Specular highlight: a long soft band and a bright dot */}
      <ellipse cx={-s.rx * 0.38} cy={-s.ry * 0.5} rx={s.rx * 0.26} ry={s.ry * 0.13} fill="#fff" opacity={0.46} transform={`rotate(-18 ${-s.rx * 0.38} ${-s.ry * 0.5})`} />
      <ellipse cx={-s.rx * 0.44} cy={-s.ry * 0.56} rx={s.rx * 0.09} ry={s.ry * 0.05} fill="#fff" opacity={0.8} transform={`rotate(-18 ${-s.rx * 0.44} ${-s.ry * 0.56})`} />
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
  // No shadows under the seeds: they only made the seeds look blurry and faded.
  return (
    <svg
      viewBox={viewBox ?? `0 0 ${VIEW} ${VIEW}`}
      className="throw-field"
      role="img"
      aria-label={`Throw ${value}, ${kind ?? 'unknown'} throw. Seeds: ${brightCount} bright, ${seeds.length - brightCount} dark.`}
    >
      <defs>
        <radialGradient id="seedBody" cx="34%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#c98f5c" />
          <stop offset="35%" stopColor="#8a4f27" />
          <stop offset="75%" stopColor="#4d2713" />
          <stop offset="100%" stopColor="#220f06" />
        </radialGradient>
        <linearGradient id="seedEdge" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3a1c0c" />
          <stop offset="100%" stopColor="#120803" />
        </linearGradient>
        <radialGradient id="seedCream" cx="38%" cy="34%" r="70%">
          <stop offset="0%" stopColor="#fffbea" />
          <stop offset="60%" stopColor="#f2e1b0" />
          <stop offset="100%" stopColor="#d7bb7a" />
        </radialGradient>
      </defs>

      {seeds.map((s, i) => (
        <Seed key={i} s={s} t={t} />
      ))}

    </svg>
  );
}
