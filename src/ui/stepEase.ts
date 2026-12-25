/**
 * Time to wait before the next cell of a coin's walk: slow at the start and the end, quickest in the middle
 * (ease in, ease out). `from` is where the walk began, `index` the cell it stands on, `target` where it ends.
 * A one-cell move just takes the base time.
 */
export function easedStepMs(base: number, from: number, index: number, target: number): number {
  const span = Math.abs(target - from);
  if (span <= 1) return base;
  const p = Math.min(1, Math.max(0, Math.abs(index - from) / span));
  // 2.0x of the base at both ends, 0.7x in the middle
  return Math.round(base * (0.7 + 1.3 * (1 - Math.sin(Math.PI * p))));
}
