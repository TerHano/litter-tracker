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

/** 0 -> "12a", 13 -> "1p". Compact enough for 24 axis ticks. */
export const hourLabel = (hour: number) => {
  const suffix = hour < 12 ? 'a' : 'p'
  const h = hour % 12 === 0 ? 12 : hour % 12
  return `${h}${suffix}`
}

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
