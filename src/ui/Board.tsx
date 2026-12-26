import { useId, type CSSProperties } from 'react';
import { HOME_SIDE_TURNS, SAFE_CELL_IDS, isSafeCell, type HomeSide } from '../game/boardConfig';
import { BEFORE_CENTRE_INDEX, FINISHED_INDEX, routeForSide } from '../game/pathConfig';
import { cellToId, idToCell, rotateCell } from '../game/coords';
import { SEAT_COLORS } from '../game/playerConfig';
import type { Coin } from '../game/types';
import {
  CELL,
  CENTRE,
  VIEW,
  cellCentre,
  gridBounds,
  homePathTop,
  homeSlot,
  type Point,
} from './boardGeometry';

export interface BoardSeat {
  seat: number;
  name: string;
  side: HomeSide;
}

export interface BoardProps {
  seats: BoardSeat[];
  coins: Coin[];
  /** Track index to draw a coin at, when it differs from its real one (animation). */
  displayIndex?: (coin: Coin) => number;
  /** Show the numbered route of one seat. */
  routeSeat?: number | null;
  /** Seats whose path is drawn as arrows in the seat's colour (everyone's, so each player can see where the others go). */
  pathSeats?: number[];
  /** The seat whose turn it is: a spotlight rests on its home and glides to the next player's home. */
  spotlightSeat?: number | null;
  selectedCoinId?: string | null;
  /** The coin the Hint button suggests moving: it pulses. */
  hintCoinId?: string | null;
  /** Coins the current player may move (click to move). Values are the badge text. */
  legal?: Record<string, string>;
  onCoinClick?: (coinId: string) => void;
  showSafeMarks?: boolean;
  /**
   * How far the whole board is turned, in degrees (clockwise). The viewer's own home is turned
   * to the bottom. Text stays upright; only the positions turn.
   */
  degrees?: number;
  /**
   * Pass and play: the number on each coin is turned to face the player who owns it (upside down for the player across the table,
   * on its side for the players at the sides). Off: every number stays upright.
   */
  faceOwner?: boolean;
  /**
   * Chalk drawing, 0 to 1. When set, the board is drawn from scratch: each line is chalked in
   * order with a chalk stick moving along it. Undefined = the board is fully drawn (game view).
   */
  drawProgress?: number;
}

/** The lines that are chalked, in drawing order: the 112 grid segments, then the 26 X-mark lines. */
function chalkLineOrder(gx: number, gy: number) {
  const grid = chalkEdges(gx, gy).map((e) => ({ x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 }));
  const xs: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (const id of SAFE_CELL_IDS) {
    const c = cellCentre(id);
    const d = CELL / 2 - 2;
    xs.push({ x1: c.x - d, y1: c.y - d, x2: c.x + d, y2: c.y + d });
    xs.push({ x1: c.x + d, y1: c.y - d, x2: c.x - d, y2: c.y + d });
  }
  return [...grid, ...xs];
}

/** How much of item `index` is chalked when the whole board is at `progress` (0-1). */
function chalkedFraction(progress: number, total: number, index: number): number {
  return Math.min(1, Math.max(0, progress * total - index));
}

/** Dash settings that show only the chalked part of a line (pathLength 1). */
function chalkDashProps(frac: number) {
  return { pathLength: 1, strokeDasharray: '1 1', strokeDashoffset: 1 - frac } as const;
}

/** A colour (#rrggbb) mixed towards white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const target = amount >= 0 ? 255 : 0;
  const k = Math.abs(amount);
  const mix = (c: number) => Math.round(c + (target - c) * k);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** The gradients that make a seat's coins look solid: a shaded face, a bevelled rim and a side. Ids carry the board's own prefix. */
function CoinGradients({ prefix, seat, color }: { prefix: string; seat: number; color: string }) {
  return (
    <>
      <radialGradient id={`${prefix}-face-${seat}`} cx="36%" cy="30%" r="80%">
        <stop offset="0%" stopColor={shade(color, 0.5)} />
        <stop offset="30%" stopColor={shade(color, 0.14)} />
        <stop offset="70%" stopColor={color} />
        <stop offset="100%" stopColor={shade(color, -0.5)} />
      </radialGradient>
      <linearGradient id={`${prefix}-rim-${seat}`} x1="0.1" y1="0" x2="0.9" y2="1">
        <stop offset="0%" stopColor={shade(color, 0.85)} />
        <stop offset="30%" stopColor={shade(color, 0.25)} />
        <stop offset="60%" stopColor={shade(color, -0.2)} />
        <stop offset="100%" stopColor={shade(color, -0.7)} />
      </linearGradient>
      <linearGradient id={`${prefix}-side-${seat}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={shade(color, -0.3)} />
        <stop offset="100%" stopColor={shade(color, -0.78)} />
      </linearGradient>
    </>
  );
}

/**
 * One coin, round and solid, like a real enamelled coin: a thick side, a bevelled and milled rim, a dished face
 * lit from the top left, a bright edge light, a soft reflection and a shadow on the board. Every player's coins are
 * the same shape; the colour tells them apart.
 */
function Coin3D({ prefix, seat, color, scale, selected, movable }: { prefix: string; seat: number; color: string; scale: number; selected: boolean; movable: boolean }) {
  const ring = selected || movable;
  const dark = shade(color, -0.7);
  return (
    <g transform={`scale(${scale})`}>
      <g>
        {/* Soft shadow on the board, darkest right under the coin */}
        <ellipse cx={2.6} cy={12.6} rx={13.4} ry={4.8} fill="#000" opacity={0.12} />
        <ellipse cx={2.2} cy={12} rx={12} ry={4} fill="#000" opacity={0.2} />
        <ellipse cx={1.6} cy={11.2} rx={10.4} ry={3} fill="#000" opacity={0.3} />
        {/* Thickness: the side of the coin */}
        <rect x={-11.7} y={0} width={23.4} height={3.6} fill={`url(#${prefix}-side-${seat})`} />
        <circle cx={0} cy={3.6} r={11.7} fill={`url(#${prefix}-side-${seat})`} />
        <path d="M -11.2 1.6 Q 0 5.4 11.2 1.6" fill="none" stroke="#000" strokeOpacity={0.2} strokeWidth={0.6} />
        {/* Bevelled rim, lit from the top left */}
        <circle cx={0} cy={0} r={11.7} fill={`url(#${prefix}-rim-${seat})`} stroke={dark} strokeWidth={0.6} />
        {/* Milled edge */}
        <circle cx={0} cy={0} r={10.6} fill="none" stroke="#000" strokeOpacity={0.3} strokeWidth={1.1} strokeDasharray="0.9 1.1" />
        {/* The dish: a step down from the rim to the face */}
        <circle cx={0} cy={0} r={9.2} fill={shade(color, -0.55)} />
        <circle cx={0.5} cy={0.6} r={8.7} fill={`url(#${prefix}-face-${seat})`} />
        {/* Inner edge: shadow on the top left (the wall of the dish), light on the bottom right */}
        <path d="M -6.2 -6.4 A 8.9 8.9 0 0 1 6.6 -6" fill="none" stroke="#000" strokeOpacity={0.35} strokeWidth={1} strokeLinecap="round" />
        <path d="M 6.4 6.2 A 8.9 8.9 0 0 1 -6 6.8" fill="none" stroke="#fff" strokeOpacity={0.3} strokeWidth={0.9} strokeLinecap="round" />
        {/* Bright light along the rim, top left, and a faint bounce light bottom right */}
        <path d="M -9.4 -4.6 A 10.6 10.6 0 0 1 -3.6 -10" fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={1.5} strokeLinecap="round" />
        <path d="M 8 7.4 A 10.6 10.6 0 0 1 3.4 10.2" fill="none" stroke="#fff" strokeOpacity={0.3} strokeWidth={1} strokeLinecap="round" />
        {/* Glossy reflection on the face */}
        <ellipse cx={-3.1} cy={-4.6} rx={4.4} ry={2.1} transform="rotate(-35 -3.1 -4.6)" fill="#fff" opacity={0.42} />
        <ellipse cx={-3.6} cy={-5.2} rx={1.8} ry={0.8} transform="rotate(-35 -3.6 -5.2)" fill="#fff" opacity={0.7} />
        {ring && <circle cx={0} cy={1.4} r={13.6} fill="none" stroke="#e9b949" strokeWidth={selected ? 1.9 : 1.5} />}
      </g>
    </g>
  );
}

/**
 * The way into the centre, drawn like a coach's sketch: three thin arrows for each seat, in the seat's colour, one for each step
 * inward: outer to middle layer, middle to inner layer, inner layer to the centre. Each runs from the middle of one box to the middle of the next. Seats that share a box are drawn side by side.
 */
const PATH_ARROWS: readonly (readonly [number, number])[] = [
  [23, 24], // outer layer to the middle layer: E1 to F2
  [39, 40], // middle layer to the inner layer: E2 to E3
  [47, 48], // inner layer to the centre: D3 to D4
];

function PathArrows({ seats, pathSeats }: { seats: BoardSeat[]; pathSeats: number[] }) {
  const shown = seats.filter((s) => pathSeats.includes(s.seat));
  const unit = (a: Point, b: Point): Point => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };
  return (
    <g className="path-arrows" aria-hidden="true" filter="url(#chalk-colour)">
      {shown.map((seat) => {
        const turns = HOME_SIDE_TURNS[seat.side];
        const ids = routeForSide(seat.side);
        // Box centres: the route, then D3 turned to this side, then the centre.
        const boxes: Point[] = [
          ...ids.map((id) => cellCentre(id)),
          cellCentre(cellToId(rotateCell(idToCell('D3'), turns))),
          { x: CENTRE, y: CENTRE },
        ];
        const color = SEAT_COLORS[seat.seat % SEAT_COLORS.length];
        const spread = 0; // arrows run exactly through the middle of the boxes
        return (
          <g key={seat.seat} style={{ '--arrow': color } as CSSProperties}>
            {PATH_ARROWS.map(([from, to], n) => {
              const pts = boxes.slice(from, to + 1);
              if (pts.length < 2) return null;
              // Slide the arrow sideways so another seat's arrow on the same boxes stays visible.
              const dir = unit(pts[0], pts[1]);
              const dx = -dir.y * spread;
              const dy = dir.x * spread;
              // Half a step long, sitting in the middle of the two boxes: from a quarter to three quarters of the way.
              const at = (t: number) => ({
                x: pts[0].x + (pts[1].x - pts[0].x) * t + dx,
                y: pts[0].y + (pts[1].y - pts[0].y) * t + dy,
              });
              const start = at(0.25);
              const tip = at(0.75);
              const headLen = 9;
              const base = { x: tip.x - dir.x * headLen, y: tip.y - dir.y * headLen };
              const f = (v: number) => v.toFixed(1);
              // An open chalk "V" head: two strokes back from the tip.
              const head =
                `M ${f(base.x - dir.y * 6)} ${f(base.y + dir.x * 6)} ` +
                `L ${f(tip.x)} ${f(tip.y)} ` +
                `L ${f(base.x + dir.y * 6)} ${f(base.y - dir.x * 6)}`;
              const shaft = { x1: f(start.x), y1: f(start.y), x2: f(tip.x), y2: f(tip.y) };
              return (
                <g key={n}>
                  <line {...shaft} className="path-smudge" />
                  <path d={head} className="path-smudge" />
                  <line {...shaft} className="path-shaft" />
                  <path d={head} className="path-head" />
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
}

/** Every chalk segment of the 7x7 grid, with the key used by chalkWear.ts. */
function chalkEdges(gx: number, gy: number) {
  const out: { key: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let c = 0; c <= 7; c++) {
    for (let r = 0; r < 7; r++) {
      out.push({ key: `v${c}-${r}`, x1: gx + c * CELL, y1: gy + r * CELL, x2: gx + c * CELL, y2: gy + (r + 1) * CELL });
    }
  }
  for (let r = 0; r <= 7; r++) {
    for (let c = 0; c < 7; c++) {
      out.push({ key: `h${r}-${c}`, x1: gx + c * CELL, y1: gy + r * CELL, x2: gx + (c + 1) * CELL, y2: gy + r * CELL });
    }
  }
  return out;
}

const SIDE_FOR_SEAT: HomeSide[] = ['top', 'right', 'bottom', 'left'];

function sideOf(seats: BoardSeat[], seat: number): HomeSide {
  return seats.find((s) => s.seat === seat)?.side ?? SIDE_FOR_SEAT[seat] ?? 'top';
}

function coinNumber(id: string): number {
  return Number(id.split('-c')[1] ?? 0) + 1;
}

/** Cell ID where a coin sits for a given track index, or null for home or the centre. */
export function cellIdAt(seats: BoardSeat[], seat: number, index: number): string | null {
  if (index < 0 || index > BEFORE_CENTRE_INDEX) return null;
  const side = sideOf(seats, seat);
  // The box just before the centre is counted as a step but is not on the route list: it is D3 turned to this
  // player's side. A coin never stops there, but it walks through it on its way in.
  if (index === BEFORE_CENTRE_INDEX) return cellToId(rotateCell(idToCell('D3'), HOME_SIDE_TURNS[side]));
  return routeForSide(side)[index];
}

/** Offsets for coins sharing a safe cell, so each one stays visible. */
const STACK_OFFSETS: Point[] = [
  { x: -11, y: -9 }, { x: 11, y: -9 }, { x: -11, y: 9 }, { x: 11, y: 9 },
  { x: 0, y: -18 }, { x: 0, y: 18 }, { x: 0, y: 0 },
];

/** Pixel position of a coin. The board draws coins from coordinates, never from screen size. */
export function coinPoint(
  seats: BoardSeat[],
  coin: Coin,
  index: number,
  homeIndex: number,
  stackOffset: Point = { x: 0, y: 0 },
): Point {
  // Position follows the track index, so an animated coin can still walk the track
  // even though its engine state has already changed.
  if (index < 0) {
    return homeSlot(sideOf(seats, coin.seat), homeIndex);
  }
  if (index >= FINISHED_INDEX) {
    const angle = (coin.seat * Math.PI) / 2 + Math.PI / 4;
    return { x: CENTRE + 16 * Math.cos(angle), y: CENTRE + 16 * Math.sin(angle) };
  }
  const cellId = cellIdAt(seats, coin.seat, index) as string;
  const base = cellCentre(cellId);
  return { x: base.x + stackOffset.x, y: base.y + stackOffset.y };
}

export function Board({
  seats,
  coins,
  displayIndex,
  routeSeat = null,
  spotlightSeat = null,
  pathSeats,
  selectedCoinId = null,
  hintCoinId = null,
  legal = {},
  onCoinClick,
  showSafeMarks = true,
  degrees = 0,
  faceOwner = false,
  drawProgress,
}: BoardProps) {
  const drawing = drawProgress !== undefined;
  const drawTotal = 112 + 26;
  const { x: gx0, y: gy0 } = gridBounds();
  const chalkItems = drawing ? chalkLineOrder(gx0, gy0) : [];
  const headPos = drawing ? drawProgress * drawTotal : 0;
  const headIdx = Math.min(drawTotal - 1, Math.floor(headPos));
  const headItem = chalkItems[headIdx];
  const headFrac = headPos - headIdx;
  const showHead = drawing && drawProgress! < 1 && headItem !== undefined;
  // Home tabs are drawn in the first sixth of the drawing.
  const tabFrac = drawing ? Math.min(1, drawProgress! * 6) : 1;
  const upright: CSSProperties = {
    transform: `rotate(${-degrees}deg)`,
    transformBox: 'fill-box',
    transformOrigin: 'center',
    transition: 'transform 800ms cubic-bezier(0.2, 0.8, 0.2, 1)',
  };
  /** A coin's number: upright on the screen, or (pass and play) turned to face the seat that owns the coin. */
  const turnsNow = ((Math.round(degrees / 90) % 4) + 4) % 4;
  const numberStyle = (seat: number): CSSProperties => {
    const side = seats.find((s) => s.seat === seat)?.side;
    if (!faceOwner || !side) return upright;
    const place = (HOME_SIDE_TURNS[side] + turnsNow) % 4; // 0 top, 1 right, 2 bottom, 3 left, as drawn
    const face = ((place + 2) % 4) * 90; // bottom 0, left 90, top 180, right 270
    return { ...upright, transform: `rotate(${-degrees + face}deg)` };
  };
  const { x: gx, y: gy } = gridBounds();
  const routeIds =
    routeSeat !== null && seats[routeSeat] ? routeForSide(seats[routeSeat].side) : null;
  const colorOf = (seat: number) => SEAT_COLORS[seat % SEAT_COLORS.length];
  const gradId = useId().replace(/:/g, '');

  // Coins that share a safe cell are spread out so none hides another.
  const stackOffset = new Map<string, Point>();
  const onSafe = new Map<string, string[]>();
  for (const coin of coins) {
    const idx = displayIndex ? displayIndex(coin) : coin.pathIndex;
    if (idx < 0 || idx >= FINISHED_INDEX) continue;
    const cellId = cellIdAt(seats, coin.seat, idx);
    if (!cellId || !isSafeCell(cellId)) continue;
    onSafe.set(cellId, [...(onSafe.get(cellId) ?? []), coin.id]);
  }
  for (const ids of onSafe.values()) {
    ids.sort().forEach((id, i) => stackOffset.set(id, STACK_OFFSETS[i % STACK_OFFSETS.length]));
  }

  // Coins at the centre: the top coin of each seat's pile shows how many of that seat's coins are there.
  const centreCount = new Map<number, number>();
  const centreTop = new Map<number, string>();
  for (const coin of coins) {
    const idx = displayIndex ? displayIndex(coin) : coin.pathIndex;
    if (idx < FINISHED_INDEX) continue;
    centreCount.set(coin.seat, (centreCount.get(coin.seat) ?? 0) + 1);
    centreTop.set(coin.seat, coin.id); // drawn last = on top
  }

  // Each coin's slot in its home semicircle is its position among its seat's coins.
  const homeIndex = new Map<string, number>();
  for (const seat of seats) {
    coins
      .filter((c) => c.seat === seat.seat)
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((c, i) => homeIndex.set(c.id, i));
  }


  // Two stacked layers: the chalk lines (static, so coin moves never repaint them) and the coins.
  return (
    <div className="board-stack">
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      aria-hidden="true"
      focusable="false"
      className="board board-lines"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        {/* Rough, powdery edges so the lines look drawn by hand with chalk. */}
        <filter id="chalk" x="-3%" y="-3%" width="106%" height="106%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="edge" />
          <feDisplacementMap in="SourceGraphic" in2="edge" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="rough" />
          <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="9" result="grain" />
          <feColorMatrix
            in="grain"
            type="matrix"
            values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -3.2 2.3"
            result="speckle"
          />
          <feComposite in="rough" in2="speckle" operator="in" />
        </filter>
      </defs>

      {/* The whole board turns as one layer, so the viewer's home is at the bottom */}
      <g className="rotor" style={{ transform: `rotate(${degrees}deg)` }}>

      <g filter="url(#chalk)" className="chalk-layer">
        {/* Four semicircular home extensions, outlined in chalk */}
        {(Object.keys(HOME_SIDE_TURNS) as HomeSide[]).map((side) => (
          <g key={side} transform={`rotate(${HOME_SIDE_TURNS[side] * 90} ${CENTRE} ${CENTRE})`}>
            <path d={homePathTop()} fill="none" className="chalk-outline" {...(drawing ? chalkDashProps(tabFrac) : {})} />
          </g>
        ))}

        {/* Grid: one chalk line per cell edge */}
        {chalkEdges(gx, gy).map((e, idx) => {
          const frac = drawing ? chalkedFraction(drawProgress!, drawTotal, idx) : 1;
          const drawProps = drawing ? chalkDashProps(frac) : {};
          return (
            <g key={e.key}>
              <line x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} className="chalk-underlay" {...drawProps} />
              <line x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} className="chalk" {...drawProps} />
            </g>
          );
        })}
      </g>

      {/* Safe-cell X marks, drawn in chalk too */}
      <g filter="url(#chalk)">
        {showSafeMarks &&
          SAFE_CELL_IDS.map((id, k) => {
            const c = cellCentre(id);
            const d = CELL / 2 - 2; // reaches the cell corners (2 units in for the round line caps)
            const f1 = drawing ? chalkedFraction(drawProgress!, drawTotal, 112 + 2 * k) : 1;
            const f2 = drawing ? chalkedFraction(drawProgress!, drawTotal, 112 + 2 * k + 1) : 1;
            return (
              <g key={`safe-${id}`} className="safe-mark">
                <line x1={c.x - d} y1={c.y - d} x2={c.x + d} y2={c.y + d} {...(drawing ? chalkDashProps(f1) : {})} />
                <line x1={c.x + d} y1={c.y - d} x2={c.x - d} y2={c.y + d} {...(drawing ? chalkDashProps(f2) : {})} />
              </g>
            );
          })}
      </g>

      </g>
    </svg>
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      role="img"
      aria-label="Ashta Chamma board"
      className="board board-coins"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        {/* Coloured chalk: the same rough, powdery look as the board lines, over the whole board. */}
        <filter id="chalk-colour" filterUnits="userSpaceOnUse" x="0" y="0" width={VIEW} height={VIEW}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="11" result="edge" />
          <feDisplacementMap in="SourceGraphic" in2="edge" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="rough" />
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="5" result="grain" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.6 2.1" result="speckle" />
          <feComposite in="rough" in2="speckle" operator="in" />
        </filter>
        {[...new Set(seats.map((x) => x.seat))].map((seat) => (
          <CoinGradients key={seat} prefix={gradId} seat={seat} color={colorOf(seat)} />
        ))}
        {[...new Set(seats.map((x) => x.seat))].map((seat) => (
          <radialGradient key={`sp${seat}`} id={`${gradId}-spot-${seat}`}>
            <stop offset="0%" stopColor="#fff6d6" stopOpacity="0.3" />
            <stop offset="30%" stopColor={shade(colorOf(seat), 0.35)} stopOpacity="0.2" />
            <stop offset="65%" stopColor={colorOf(seat)} stopOpacity="0.07" />
            <stop offset="100%" stopColor={colorOf(seat)} stopOpacity="0" />
          </radialGradient>
        ))}
        <linearGradient id="chalkStick" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="55%" stopColor="#ece5d0" />
          <stop offset="100%" stopColor="#b9b09a" />
        </linearGradient>
      </defs>
      <g className="rotor" style={{ transform: `rotate(${degrees}deg)` }}>

      {/* Route overlay: the numbered path of one seat */}
      {routeIds && (
        <g className="route" aria-label="Route overlay">
          <polyline
            points={routeIds
              .map((id) => {
                const p = cellCentre(id);
                return `${p.x},${p.y}`;
              })
              .join(' ')}
          />
          {routeIds.map((id, i) => {
            const p = cellCentre(id);
            return (
              <g key={`r-${id}`} transform={`translate(${p.x} ${p.y})`}>
                <circle r={10} className="route-dot" />
                <text textAnchor="middle" dominantBaseline="central" className="route-num" style={upright}>
                  {i + 1}
                </text>
              </g>
            );
          })}
        </g>
      )}

      {/* Everyone's path, as arrows in each player's colour */}
      {spotlightSeat !== null && seats.some((x) => x.seat === spotlightSeat) && (() => {
        // The middle of the home tab of the player whose turn it is. The light glides here when the turn changes.
        const side = sideOf(seats, spotlightSeat);
        const slots = [0, 1, 2, 3, 4, 5, 6].map((n) => homeSlot(side, n));
        const hx = slots.reduce((a, q) => a + q.x, 0) / slots.length;
        const hy = slots.reduce((a, q) => a + q.y, 0) / slots.length;
        return (
          <g className="spotlight" aria-hidden="true" style={{ transform: `translate(${hx.toFixed(1)}px, ${hy.toFixed(1)}px)` }}>
            <circle r="105" fill={`url(#${gradId}-spot-${spotlightSeat})`} className="spotlight-pool" />
          </g>
        );
      })()}
      {pathSeats && pathSeats.length > 0 && <PathArrows seats={seats} pathSeats={pathSeats} />}

      {/* Where the selected coin would land */}


      {/* Coins */}
      {coins.map((coin) => {
        const index = displayIndex ? displayIndex(coin) : coin.pathIndex;
        const at = coinPoint(seats, coin, index, homeIndex.get(coin.id) ?? 0, stackOffset.get(coin.id));
        const isLegal = Object.prototype.hasOwnProperty.call(legal, coin.id);
        const isSelected = selectedCoinId === coin.id;
        const seatName = seats.find((s) => s.seat === coin.seat)?.name ?? `Seat ${coin.seat + 1}`;
        const where =
          coin.state === 'HOME'
            ? 'at home'
            : coin.state === 'FINISHED' || index >= FINISHED_INDEX
              ? 'at the centre'
              : 'on the track';
        const scale = index < 0 ? 0.6 : 1; // seeds in a home tab are drawn smaller
        const label = `${seatName}, coin ${coinNumber(coin.id)}, ${where}${isLegal ? ', can move' : ''}`;
        const clickable = isLegal && !!onCoinClick;
        return (
          <g
            key={coin.id}
            className={`coin${isSelected ? ' is-selected' : ''}${isLegal ? ' is-legal' : ''}${hintCoinId === coin.id ? ' is-hint' : ''}`}
            style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
            role={clickable ? 'button' : 'img'}
            tabIndex={clickable ? 0 : -1}
            aria-label={label}
            onClick={clickable ? () => onCoinClick!(coin.id) : undefined}
            onKeyDown={
              clickable
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onCoinClick!(coin.id);
                    }
                  }
                : undefined
            }
          >
            <Coin3D prefix={gradId} seat={coin.seat} color={colorOf(coin.seat)} scale={scale} selected={isSelected} movable={isLegal} />
            <text textAnchor="middle" dominantBaseline="central" className="coin-num" fontSize={11 * scale} style={numberStyle(coin.seat)}>
              {index >= FINISHED_INDEX ? (centreTop.get(coin.seat) === coin.id ? centreCount.get(coin.seat) : '') : coinNumber(coin.id)}
            </text>
          </g>
        );
      })}

      </g>
      {/* The chalk piece, drawing: it moves along the line being chalked, pointing along it */}
      {showHead && headItem && (
        <g
          className="chalk-piece"
          transform={`translate(${headItem.x1 + (headItem.x2 - headItem.x1) * headFrac} ${headItem.y1 + (headItem.y2 - headItem.y1) * headFrac}) rotate(${(Math.atan2(headItem.y2 - headItem.y1, headItem.x2 - headItem.x1) * 180) / Math.PI})`}
        >
          <ellipse cx={-6} cy={6} rx={34} ry={8} fill="#000" opacity={0.35} />
          <rect x={-30} y={-6} width={60} height={12} rx={6} fill="url(#chalkStick)" stroke="#9c9482" strokeWidth={0.7} />
          <rect x={-30} y={-6} width={60} height={3.2} rx={1.6} fill="#ffffff" opacity={0.55} />
          <circle cx={30} cy={0} r={3.2} fill="#ffffff" />
          <circle cx={31.5} cy={0} r={6} fill="#ffffff" opacity={0.25} />
        </g>
      )}
    </svg>
    </div>
  );
}
