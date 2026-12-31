/**
 * Compute a new sortOrder for an issue dropped at `newIndex` of a sorted
 * array of siblings (the moved item already excluded).
 *
 * - No neighbors: return 1024 (first item in its list).
 * - No previous neighbor: `next.sortOrder - 1024` (dropped at top).
 * - No next neighbor: `prev.sortOrder + 1024` (dropped at bottom).
 * - Both neighbors: midpoint.
 *
 * Midpoint can exhaust float precision after many reorders between the
 * same two neighbors. Pair with `needsRenumber` and call the backend's
 * `renumberChildren` mutation when the gap is too small.
 */
export function computeSortOrder(
  sorted: readonly { sortOrder: number }[],
  newIndex: number,
): number {
  const prev = sorted[newIndex - 1];
  const next = sorted[newIndex];
  if (!prev && !next) return 1024;
  if (!prev) return next.sortOrder - 1024;
  if (!next) return prev.sortOrder + 1024;
  return (prev.sortOrder + next.sortOrder) / 2;
}

/**
 * Threshold below which the midpoint between two neighbors is so small
 * that further reorders would lose precision. 0.0001 leaves us plenty of
 * headroom for typical usage while triggering renumber well before
 * `Number.EPSILON` becomes a real concern.
 */
const RENUMBER_THRESHOLD = 0.0001;

/**
 * True iff dropping at `newIndex` into `sorted` would produce a sub-
 * threshold gap between neighbors. Only meaningful when both neighbors
 * exist (edge drops can't run out of precision).
 */
export function needsRenumber(
  sorted: readonly { sortOrder: number }[],
  newIndex: number,
): boolean {
  const prev = sorted[newIndex - 1];
  const next = sorted[newIndex];
  if (!prev || !next) return false;
  return Math.abs(next.sortOrder - prev.sortOrder) < RENUMBER_THRESHOLD;
}
