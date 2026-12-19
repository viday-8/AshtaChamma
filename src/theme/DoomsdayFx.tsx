import { useMemo } from 'react';
import { useSiteTheme } from './siteThemeStore';

/** A tiny repeatable "random" so the embers do not jump around when the page draws again. */
function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * The moving parts of the Doomsday site theme: green embers drifting up, a flicker of lightning behind the clouds,
 * a faint scan line, and Doom's mask watching from the corner. It sits behind the game, never takes a tap, and
 * stops moving for anyone who asked their device for less motion (the CSS does that).
 */
export function DoomsdayFx() {
  const theme = useSiteTheme();
  const embers = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        left: Math.round(seeded(i + 1) * 100),
        size: 2 + Math.round(seeded(i + 40) * 4),
        dur: 9 + Math.round(seeded(i + 80) * 12),
        delay: -Math.round(seeded(i + 120) * 20),
        drift: Math.round((seeded(i + 160) - 0.5) * 120),
      })),
    [],
  );
  if (theme !== 'doomsday') return null;
  return (
    <div className="doom-fx" aria-hidden="true">
      <div className="doom-lightning" />
      <div className="doom-embers">
        {embers.map((e, i) => (
          <i key={i} style={{ left: `${e.left}%`, width: e.size, height: e.size, animationDuration: `${e.dur}s`, animationDelay: `${e.delay}s`, ['--drift' as string]: `${e.drift}px` }} />
        ))}
      </div>
      <div className="doom-scan" />
      <svg className="doom-mask" viewBox="0 0 200 240" focusable="false">
        <defs>
          <linearGradient id="doom-silver" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e4ece7" />
            <stop offset="1" stopColor="#7e9288" />
          </linearGradient>
        </defs>
        {/* the hood */}
        <path d="M100 6C48 6 14 52 14 112c0 44 10 92 20 128h132c10-36 20-84 20-128C186 52 152 6 100 6Z" fill="#0d3a24" />
        <path d="M100 26c-38 0-62 36-62 86 0 30 6 62 14 90h96c8-28 14-60 14-90 0-50-24-86-62-86Z" fill="#071a11" />
        {/* the mask */}
        <path d="M100 44c-26 0-44 22-44 56 0 26 8 46 20 64 6 9 14 20 24 28 10-8 18-19 24-28 12-18 20-38 20-64 0-34-18-56-44-56Z" fill="url(#doom-silver)" />
        {/* eyes, brow and the grille of the mouth */}
        <path d="M70 90l22 8-4 10-22-6Zm60 0l-22 8 4 10 22-6Z" fill="#031208" />
        <circle cx="80" cy="102" r="2.6" fill="#3dff9a" />
        <circle cx="120" cy="102" r="2.6" fill="#3dff9a" />
        <path d="M100 108v30" stroke="#5c7066" strokeWidth="2" />
        <path d="M88 150h24M90 158h20M93 166h14" stroke="#4a5f55" strokeWidth="2.4" strokeLinecap="round" />
        {/* rivets */}
        <circle cx="62" cy="70" r="2" fill="#c9a24a" />
        <circle cx="138" cy="70" r="2" fill="#c9a24a" />
        {/* the clasp at the throat */}
        <path d="M100 206l-16 12 16 14 16-14Z" fill="#c9a24a" />
      </svg>
    </div>
  );
}
