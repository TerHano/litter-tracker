/** Shared formatting. Dates arrive as UTC ISO strings and are rendered in the
 *  browser's locale; the day/hour *bucketing* is done server-side in the
 *  configured timezone, so never re-bucket here. */

export const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })

export const fullDay = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })

/** Epoch-ms variant, for numeric time axes. */
export const shortDayFromMs = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

export const timeOnly = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })

const hour12 = (hour: number) => (hour % 12 === 0 ? 12 : hour % 12)

/** Compact form for axis ticks, where space is tight: 0 -> "12a", 13 -> "1p". */
export const hourTick = (hour: number) =>
  `${hour12(hour)}${hour < 12 ? 'a' : 'p'}`

/** Full form for prose -- captions and tooltips: 0 -> "12 AM", 13 -> "1 PM". */
export const hourLabel = (hour: number) =>
  `${hour12(hour)} ${hour < 12 ? 'AM' : 'PM'}`

export const relativeAge = (seconds: number | null) => {
  if (seconds === null) return 'never'
  if (seconds < 90) return `${Math.round(seconds)}s ago`
  const minutes = seconds / 60
  if (minutes < 90) return `${Math.round(minutes)}m ago`
  const hours = minutes / 60
  if (hours < 36) return `${Math.round(hours)}h ago`
  return `${Math.round(hours / 24)}d ago`
}

export const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? '--' : `${Math.round(value)}%`

export const lbs = (value: number | null | undefined) =>
  value === null || value === undefined ? '--' : `${value.toFixed(2)} lb`

/**
 * Trailing mean over `window` points. Returns null until the window is full,
 * so the line starts where it becomes meaningful instead of ramping up from a
 * partial average that reads as a real dip.
 */
export function rollingMean<T>(
  rows: T[],
  window: number,
  value: (row: T) => number,
): (number | null)[] {
  const out: (number | null)[] = []
  let sum = 0
  for (let i = 0; i < rows.length; i++) {
    sum += value(rows[i])
    if (i >= window) sum -= value(rows[i - window])
    out.push(i >= window - 1 ? sum / window : null)
  }
  return out
}

/** Whole days between an ISO timestamp and now, floored. Negative clamps to 0
 *  so a clock skew never shows "-1 days ago". */
export const daysSince = (iso: string, now: number = Date.now()) =>
  Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000))

/** "today" / "1 day" / "6 days" -- the value half of a "days since" tile. */
export const daysSinceLabel = (iso: string, now: number = Date.now()) => {
  const d = daysSince(iso, now)
  if (d === 0) return 'Today'
  return `${d} ${d === 1 ? 'day' : 'days'}`
}

/** "Jun 19, 2026" from a full timestamp. The year matters here -- these are
 *  setup dates and projections that can sit well outside the current one. */
export const monthDayYear = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

/**
 * Forward-looking counterpart to daysSinceLabel, for projected dates only.
 *
 * The hedging is baked into the label rather than left to the caller: these
 * numbers come out of a fitted rate, and "8 days" states a fact the data does
 * not support where "~8 days" does not. Sub-day values are worded instead,
 * because "Today" is the most factual-sounding thing a projection can say and
 * a tilde in front of a word reads as a typo.
 */
export const projectedDaysLabel = (days: number) => {
  if (days < 1) return 'Within a day'
  if (days < 2) return 'About a day'
  return `~${Math.round(days)} days`
}
