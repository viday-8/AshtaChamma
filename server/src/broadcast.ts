/** An announcement from the admin ("New GIF pack!"), shown to everyone until it expires. One at a time. */
export const BROADCAST_MAX_CHARS = 140;
export const BROADCAST_MAX_HOURS = 72;

export interface BroadcastView {
  /** Changes with every new message, so a player who dismissed one still sees the next. */
  id: string;
  text: string;
  until: number;
}

export const cleanBroadcast = (raw: unknown): string => (typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, BROADCAST_MAX_CHARS) : '');

/** The message to show now, or null when there is none or it has run out. */
export function activeBroadcast(row: { text: string; until: number; at: number } | null, now: number): BroadcastView | null {
  return row && row.text && row.until > now ? { id: String(row.at), text: row.text, until: row.until } : null;
}

export const broadcastEnd = (hours: unknown, now: number): number => {
  const h = Math.min(BROADCAST_MAX_HOURS, Math.max(0, Number(hours) || 0));
  return h > 0 ? now + Math.round(h * 3_600_000) : 0;
};

export class SqlBroadcast {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS broadcast (id INTEGER PRIMARY KEY CHECK (id = 1), text TEXT NOT NULL, until INTEGER NOT NULL, at INTEGER NOT NULL)');
  }
  get(): { text: string; until: number; at: number } | null {
    const r = this.sql.exec('SELECT text, until, at FROM broadcast WHERE id = 1').toArray()[0];
    return r ? { text: String(r.text), until: Number(r.until), at: Number(r.at) } : null;
  }
  set(text: string, until: number, at: number): void {
    this.sql.exec('INSERT INTO broadcast (id, text, until, at) VALUES (1, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET text = excluded.text, until = excluded.until, at = excluded.at', text, until, at);
  }
}
