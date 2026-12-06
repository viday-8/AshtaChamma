/**
 * The time windows the dashboard can show: today, yesterday, the last 24 hours, 7 or 30 days, or any
 * day or span of days picked on the calendar. Days start and end at the viewer's own midnight.
 */
export type Preset = 'today' | 'yesterday' | '24h' | '7d' | '30d' | 'custom';

export const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "2026-12-06" as that day's start in local time, or null if it is not a date. */
export function parseDay(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export function dayText(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The start and end (milliseconds) of a preset or of the chosen dates. For a custom choice, an empty "to"
 * means that single day, and dates given the wrong way round are swapped. Null when no date is chosen yet.
 */
export function windowFor(preset: Preset, custom: { from: string; to: string }, now: number): { from: number; to: number } | null {
  const today = startOfDay(new Date(now));
  switch (preset) {
    case 'today':
      return { from: today, to: now };
    case 'yesterday':
      return { from: today - DAY_MS, to: today };
    case '24h':
      return { from: now - DAY_MS, to: now };
    case '7d':
      return { from: now - 7 * DAY_MS, to: now };
    case '30d':
      return { from: now - 30 * DAY_MS, to: now };
    case 'custom': {
      const a = parseDay(custom.from);
      const b = parseDay(custom.to || custom.from);
      if (a === null || b === null) return null;
      const first = Math.min(a, b);
      const last = Math.max(a, b);
      // The whole of the last day, but never into the future.
      return { from: first, to: Math.min(last + DAY_MS, now) };
    }
  }
}
