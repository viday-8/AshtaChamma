/**
 * The XP boost (for example a "double XP weekend"): the admin switches it on for a number of hours, and every XP a
 * player earns while it is on counts double. Kept in the accounts object, next to the XP it changes.
 */
export const BOOST_MULTIPLIER = 2;
/** The longest a boost can be set for in one go (hours). */
export const BOOST_MAX_HOURS = 96;

export interface BoostView {
  /** 1 when there is no boost, otherwise the multiplier. */
  multiplier: number;
  /** When it ends (ms), or 0 when there is none. */
  until: number;
}

export const boostAt = (until: number, now: number): BoostView => (until > now ? { multiplier: BOOST_MULTIPLIER, until } : { multiplier: 1, until: 0 });

/** The end time for a boost set now for `hours` (0 or less switches it off). */
export const boostEnd = (hours: unknown, now: number): number => {
  const h = Math.min(BOOST_MAX_HOURS, Math.floor(Number(hours) || 0));
  return h > 0 ? now + h * 3_600_000 : 0;
};

/** XP with the boost applied. */
export const boosted = (xp: number, multiplier: number): number => Math.round(xp * multiplier);

export class SqlBoost {
  constructor(private readonly sql: SqlStorage) {
    sql.exec('CREATE TABLE IF NOT EXISTS xp_boost (id INTEGER PRIMARY KEY CHECK (id = 1), until INTEGER NOT NULL)');
  }
  until(): number {
    const row = this.sql.exec('SELECT until FROM xp_boost WHERE id = 1').toArray()[0];
    return row ? Number(row.until) : 0;
  }
  set(until: number): void {
    this.sql.exec('INSERT INTO xp_boost (id, until) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET until = excluded.until', until);
  }
}
