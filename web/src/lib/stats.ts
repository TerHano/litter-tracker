/** Small numeric helpers, kept pure so they can be executed in a test rather
 *  than inferred from a rendered screenshot. */

/** Median of a list. Returns null for an empty list. Even counts average the
 *  two middle values, matching Postgres's percentile_cont(0.5). */
export function median(values: number[]): number | null {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const mid = sorted.length / 2
  return sorted.length % 2 === 1
    ? sorted[Math.floor(mid)]
    : (sorted[mid - 1] + sorted[mid]) / 2
}

export interface WindowedMedian {
  value: number | null
  /** Readings that fell inside the window -- shown so a figure resting on two
   *  readings is not mistaken for one resting on thirty. */
  count: number
}

/**
 * Median of readings within the last `days`, measured back from `now`.
 *
 * Median rather than mean throughout the weight path: a cat entering partially
 * or shifting mid-reading produces outliers that a mean absorbs and a median
 * discards.
 */
export function medianOverLastDays(
  readings: readonly { recordedAt: string; weight: number }[],
  days: number,
  now: number = Date.now(),
): WindowedMedian {
  const cutoff = now - days * 24 * 60 * 60 * 1000
  const inWindow = readings
    .filter((r) => Date.parse(r.recordedAt) >= cutoff)
    .map((r) => r.weight)
  return { value: median(inWindow), count: inWindow.length }
}
