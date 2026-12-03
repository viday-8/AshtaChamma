import type { CSSProperties } from 'react';
import { HOME_SIDE_TURNS, SAFE_CELL_IDS, isSafeCell, type HomeSide } from '../game/boardConfig';
import { allCellIds, idToCell } from '../game/coords';
import { FINISHED_INDEX, LAST_TRACK_INDEX, routeForSide } from '../game/pathConfig';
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
  selectedCoinId?: string | null;
  /** Coins the current player may move (click to move). Values are the badge text. */
  legal?: Record<string, string>;
  onCoinClick?: (coinId: string) => void;
  showSafeMarks?: boolean;
  /** Chalk wear per grid segment (see chalkWear.ts). */
  wear?: Record<string, { fade: number; redraw: number }>;
  /**
   * How far the whole board is turned, in degrees (clockwise). The viewer's own home is turned
   * to the bottom. Text stays upright; only the positions turn.
   */
  degrees?: number;
}

const COIN_RX = 10;
const COIN_RY = 14;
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
  if (index < 0 || index > LAST_TRACK_INDEX) return null;
  return routeForSide(sideOf(seats, seat))[index];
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
  selectedCoinId = null,
  legal = {},
  onCoinClick,
  showSafeMarks = true,
  wear = {},
  degrees = 0,
}: BoardProps) {
  const upright: CSSProperties = {
    transform: `rotate(${-degrees}deg)`,
    transformBox: 'fill-box',
    transformOrigin: 'center',
    transition: 'transform 800ms cubic-bezier(0.2, 0.8, 0.2, 1)',
  };
  const { x: gx, y: gy } = gridBounds();
  const routeIds =
    routeSeat !== null && seats[routeSeat] ? routeForSide(seats[routeSeat].side) : null;
  const colorOf = (seat: number) => SEAT_COLORS[seat % SEAT_COLORS.length];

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

  // Each coin's slot in its home semicircle is its position among its seat's coins.
  const homeIndex = new Map<string, number>();
  for (const seat of seats) {
    coins
      .filter((c) => c.seat === seat.seat)
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((c, i) => homeIndex.set(c.id, i));
  }


  return (
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      role="img"
      aria-label="Chintapikkala Aata board"
      className="board"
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
            <path d={homePathTop()} fill="none" className="chalk-outline" />
          </g>
        ))}

        {/* Grid: one segment per cell edge, so each one can wear and be redrawn */}
        {chalkEdges(gx, gy).map((e) => {
          const w = wear[e.key];
          const fade = w?.fade ?? 1;
          const redraw = w?.redraw ?? 0;
          return (
            <g key={e.key}>
              <line x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} className="chalk-underlay" style={{ opacity: 0.16 * fade }} />
              <line
                key={`${e.key}-${redraw}`}
                x1={e.x1}
                y1={e.y1}
                x2={e.x2}
                y2={e.y2}
                className={redraw > 0 ? 'chalk chalk-redraw' : 'chalk'}
                style={{ opacity: 0.94 * fade, strokeDasharray: redraw > 0 ? CELL : undefined }}
              />
            </g>
          );
        })}
      </g>

      {/* Cell IDs, for orientation */}
      {allCellIds().map((id) => {
        const { col, row } = idToCell(id);
        return (
          <text key={`lbl-${id}`} x={gx + col * CELL + 4} y={gy + row * CELL + 12} className="cell-label" style={upright}>
            {id}
          </text>
        );
      })}

      {/* Safe-cell X marks, drawn in chalk too */}
      <g filter="url(#chalk)">
        {showSafeMarks &&
          SAFE_CELL_IDS.map((id) => {
            const c = cellCentre(id);
            const d = CELL / 2 - 2; // reaches the cell corners (2 units in for the round line caps)
            return (
              <g key={`safe-${id}`} className="safe-mark">
                <line x1={c.x - d} y1={c.y - d} x2={c.x + d} y2={c.y + d} />
                <line x1={c.x + d} y1={c.y - d} x2={c.x - d} y2={c.y + d} />
              </g>
            );
          })}
      </g>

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
              : `on ${cellIdAt(seats, coin.seat, index)}`;
        const scale = index < 0 ? 0.6 : 1; // seeds in a home tab are drawn smaller
        const label = `${seatName}, coin ${coinNumber(coin.id)}, ${where}${isLegal ? ', can move' : ''}`;
        const clickable = isLegal && !!onCoinClick;
        return (
          <g
            key={coin.id}
            className={`coin${isSelected ? ' is-selected' : ''}${isLegal ? ' is-legal' : ''}`}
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
            {isSelected && <circle r={COIN_RY * scale + 7} className="coin-selected-ring" />}
            <ellipse
              rx={COIN_RX * scale}
              ry={COIN_RY * scale}
              fill={colorOf(coin.seat)}
              stroke="#fff"
              strokeWidth={2.5 * scale}
              transform="rotate(20)"
            />
            <text textAnchor="middle" dominantBaseline="central" className="coin-num" fontSize={11 * scale} style={upright}>
              {coinNumber(coin.id)}
            </text>
          </g>
        );
      })}

      </g>
    </svg>
  );
}
