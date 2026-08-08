/** Severity logic for the level meters, kept pure so it can be tested
 *  directly rather than inferred from a screenshot. */

export type LevelPolarity = 'low-is-bad' | 'high-is-bad'
export type LevelSeverity = 'ok' | 'warning' | 'critical' | 'unknown'

/** Default thresholds on the badness scale. */
export const DEFAULT_WARN_AT = 75
export const DEFAULT_CRITICAL_AT = 90

/**
 * Thresholds are expressed on a "badness" scale where 0 is fine and 100 is
 * worst, so one comparison serves both polarities: a filling waste drawer and
 * a draining litter supply are the same shape of problem measured from
 * opposite ends.
 *
 * Boundaries are inclusive -- 80 with `criticalAt: 80` reads critical.
 */
export function levelSeverity(
  value: number | null | undefined,
  polarity: LevelPolarity,
  warnAt: number = DEFAULT_WARN_AT,
  criticalAt: number = DEFAULT_CRITICAL_AT,
): LevelSeverity {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'unknown'
  }
  const pct = Math.max(0, Math.min(100, value))
  const bad = polarity === 'low-is-bad' ? 100 - pct : pct

  if (bad >= criticalAt) return 'critical'
  if (bad >= warnAt) return 'warning'
  return 'ok'
}

/**
 * Bar width cap that scales with how many bars there are.
 *
 * A fixed cap of 24px looked broken with few data points: five bars across a
 * 1000px chart filled about a tenth of each slot, reading as an empty chart
 * rather than a sparse one. Wide bars for few categories, thin for many.
 */
export function barSizeFor(count: number): number {
  if (count <= 3) return 72
  if (count <= 7) return 56
  if (count <= 14) return 40
  if (count <= 31) return 24
  return 16
}
