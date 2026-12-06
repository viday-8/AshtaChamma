import { useEffect, useRef, useState, type ReactNode } from 'react';

/** The width of a chart's box, so the drawing is made at its real size and the text is never stretched. */
function useChartWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(260, Math.round(el.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/* Small, dependency-free SVG charts for the admin dashboard. Hover or touch shows the exact numbers. */

export const CHART_COLORS = ['#f2c14e', '#56b4e9', '#2fbf71', '#e0763a', '#cc79a7', '#9aa5b1'];

function niceMax(max: number): number {
  if (max <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  const n = max / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

/** Positions a tooltip over a chart, kept inside it. */
function Tooltip({ x, children }: { x: number; children: ReactNode }) {
  return (
    <div className="adm-tip" style={{ left: `${Math.min(Math.max(x, 12), 88)}%` }} role="status">
      {children}
    </div>
  );
}

export interface LineSeries {
  name: string;
  color: string;
  values: number[];
}

/** Lines (with a soft fill) over time, with a crosshair that follows the pointer. */
export function LineChart({ labels, series, height = 190, formatLabel }: { labels: string[]; series: LineSeries[]; height?: number; formatLabel?: (i: number) => string }) {
  const [ref, W] = useChartWidth();
  const H = height;
  const pad = { l: 34, r: 10, t: 10, b: 22 };
  const n = labels.length;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const [hover, setHover] = useState<number | null>(null);
  const x = (i: number) => pad.l + (n <= 1 ? 0 : (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);

  const move = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || n === 0) return;
    const rel = ((clientX - box.left) / box.width) * W;
    const i = Math.round(((rel - pad.l) / (W - pad.l - pad.r)) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const labelEvery = Math.max(1, Math.ceil(n / 7));
  return (
    <div
      className="adm-chart"
      ref={ref}
      onPointerMove={(e) => move(e.clientX)}
      onPointerDown={(e) => move(e.clientX)}
      onPointerLeave={() => setHover(null)}
    >
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Chart over time" width={W} height={H} style={{ display: 'block' }}>
        {ticks.map((tk) => (
          <g key={tk}>
            <line x1={pad.l} x2={W - pad.r} y1={y(max * tk)} y2={y(max * tk)} className="adm-grid" />
            <text x={pad.l - 6} y={y(max * tk) + 3} textAnchor="end" className="adm-axis">
              {Math.round(max * tk)}
            </text>
          </g>
        ))}
        {labels.map((_, i) =>
          i % labelEvery === 0 ? (
            <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="adm-axis">
              {formatLabel ? formatLabel(i) : labels[i]}
            </text>
          ) : null,
        )}
        {series.map((s) => {
          const line = s.values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
          const area = `${line} L${x(n - 1).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z`;
          return (
            <g key={s.name}>
              <path d={area} fill={s.color} opacity={0.12} />
              <path d={line} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} className="adm-cross" />
            {series.map((s) => (
              <circle key={s.name} cx={x(hover)} cy={y(s.values[hover] ?? 0)} r={4} fill={s.color} stroke="#14100c" strokeWidth={1.5} />
            ))}
          </g>
        )}
      </svg>
      {hover !== null && (
        <Tooltip x={(x(hover) / W) * 100}>
          <strong>{formatLabel ? formatLabel(hover) : labels[hover]}</strong>
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} /> {s.name}: {s.values[hover] ?? 0}
            </span>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

/** Bars (for example sessions in each hour of the day). The tallest bar is highlighted. */
export function BarChart({ labels, values, color = CHART_COLORS[0], height = 170, unit = '' }: { labels: string[]; values: number[]; color?: string; height?: number; unit?: string }) {
  const [ref, W] = useChartWidth();
  const H = height;
  const pad = { l: 30, r: 6, t: 8, b: 22 };
  const max = niceMax(Math.max(1, ...values));
  const peak = values.indexOf(Math.max(...values));
  const [hover, setHover] = useState<number | null>(null);
  const slot = (W - pad.l - pad.r) / values.length;
  const labelEvery = values.length > 12 ? 3 : 1;
  return (
    <div className="adm-chart" ref={ref} onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Bar chart" width={W} height={H} style={{ display: 'block' }}>
        {[0, 0.5, 1].map((tk) => (
          <g key={tk}>
            <line x1={pad.l} x2={W - pad.r} y1={pad.t + (1 - tk) * (H - pad.t - pad.b)} y2={pad.t + (1 - tk) * (H - pad.t - pad.b)} className="adm-grid" />
            <text x={pad.l - 6} y={pad.t + (1 - tk) * (H - pad.t - pad.b) + 3} textAnchor="end" className="adm-axis">
              {Math.round(max * tk)}
            </text>
          </g>
        ))}
        {values.map((v, i) => {
          const h = (v / max) * (H - pad.t - pad.b);
          return (
            <g key={i} onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}>
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={H - pad.t - pad.b} fill="transparent" />
              <rect x={pad.l + i * slot + slot * 0.14} y={H - pad.b - h} width={slot * 0.72} height={Math.max(h, v > 0 ? 2 : 0)} rx={3} fill={color} opacity={hover === i ? 1 : i === peak && v > 0 ? 0.95 : 0.55} />
              {i % labelEvery === 0 && (
                <text x={pad.l + i * slot + slot / 2} y={H - 6} textAnchor="middle" className="adm-axis">
                  {labels[i]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <Tooltip x={((pad.l + hover * slot + slot / 2) / W) * 100}>
          <strong>{labels[hover]}</strong>
          <span>
            {values[hover]} {unit}
          </span>
        </Tooltip>
      )}
    </div>
  );
}

/** A ring split into slices, with a legend. Hover a slice or a legend row to read its share. */
export function Donut({ data, size = 150 }: { data: { label: string; value: number }[]; size?: number }) {
  const total = data.reduce((n, d) => n + d.value, 0);
  const [hover, setHover] = useState<number | null>(null);
  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="adm-donut">
      <svg viewBox="0 0 140 140" width={size} height={size} role="img" aria-label="Share chart">
        <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="18" />
        {total > 0 &&
          data.map((d, i) => {
            const len = (d.value / total) * C;
            const el = (
              <circle
                key={d.label}
                cx="70"
                cy="70"
                r={R}
                fill="none"
                stroke={CHART_COLORS[i % CHART_COLORS.length]}
                strokeWidth={hover === i ? 22 : 18}
                strokeDasharray={`${Math.max(len - 1.5, 0)} ${C - Math.max(len - 1.5, 0)}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 70 70)"
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              />
            );
            offset += len;
            return el;
          })}
        <text x="70" y="68" textAnchor="middle" className="adm-donut-n">
          {hover !== null ? data[hover].value : total}
        </text>
        <text x="70" y="84" textAnchor="middle" className="adm-axis">
          {hover !== null ? data[hover].label : 'total'}
        </text>
      </svg>
      <ul>
        {data.map((d, i) => (
          <li key={d.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} className={hover === i ? 'is-on' : ''}>
            <i style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
            <span>{d.label}</span>
            <b>{total ? Math.round((d.value / total) * 100) : 0}%</b>
          </li>
        ))}
        {data.length === 0 && <li className="muted">No data yet</li>}
      </ul>
    </div>
  );
}

/** Horizontal bars for a short list (devices, languages, screens). */
export function HBars({ data, color = CHART_COLORS[1] }: { data: { label: string; value: number }[]; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="adm-hbars">
      {data.map((d) => (
        <li key={d.label}>
          <span className="adm-hbar-label">{d.label}</span>
          <span className="adm-hbar-track">
            <span style={{ width: `${(d.value / max) * 100}%`, background: color }} />
          </span>
          <b>{d.value}</b>
        </li>
      ))}
      {data.length === 0 && <li className="muted">No data yet</li>}
    </ul>
  );
}
