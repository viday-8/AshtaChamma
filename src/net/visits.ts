import { useEffect, useState } from 'react';
import { API_BASE } from './apiBase';
import type { VisitTotals } from './telemetryTypes';

/** How many visits the game has had in total, for the home screen. Null while loading or if the server cannot say. */
export function useVisitTotals(): VisitTotals | null {
  const [totals, setTotals] = useState<VisitTotals | null>(null);
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    let alive = true;
    void fetch(`${API_BASE}/api/visits`)
      .then((r) => (r.ok ? (r.json() as Promise<VisitTotals>) : null))
      .then((v) => alive && v && Number.isFinite(v.visits) && setTotals(v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return totals;
}
