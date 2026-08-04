import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface LevelMeterProps {
  label: string
  /** 0-100. */
  value: number | null | undefined
  /**
   * 'low-is-bad'  -- litter level: running out is the problem.
   * 'high-is-bad' -- waste drawer: filling up is the problem.
   */
  polarity: 'low-is-bad' | 'high-is-bad'
  hint?: string
  loading?: boolean
}

/**
 * A single ratio against a limit -- a meter, not a one-slice pie or a one-bar
 * chart. The fill carries severity; the track is a lighter step of the same
 * ramp so state reads across the whole bar.
 */
export function LevelMeter({
  label,
  value,
  polarity,
  hint,
  loading,
}: LevelMeterProps) {
  const pct = value === null || value === undefined ? null : Math.max(0, Math.min(100, value))

  // Severity is derived from the value, so the color and the words below can
  // never disagree.
  const severity = (() => {
    if (pct === null) return 'unknown' as const
    const bad = polarity === 'low-is-bad' ? 100 - pct : pct
    if (bad >= 90) return 'critical' as const
    if (bad >= 75) return 'warning' as const
    return 'ok' as const
  })()

  const fill = {
    ok: 'var(--chart-1)',
    warning: 'var(--status-warning)',
    critical: 'var(--status-critical)',
    unknown: 'var(--muted-foreground)',
  }[severity]

  const statusWord = {
    ok: 'OK',
    warning: polarity === 'low-is-bad' ? 'Running low' : 'Filling up',
    critical: polarity === 'low-is-bad' ? 'Refill now' : 'Empty now',
    unknown: 'No reading',
  }[severity]

  return (
    <Card className="gap-0 py-4">
      <CardContent className="px-4">
        <div className="flex items-baseline justify-between">
          <p className="text-muted-foreground text-xs font-medium">{label}</p>
          {/* Severity is stated in words as well as color -- never hue alone. */}
          <span className="text-muted-foreground text-xs">{statusWord}</span>
        </div>

        {loading ? (
          <Skeleton className="mt-2 h-8 w-16" />
        ) : (
          <p className="mt-1 text-3xl font-semibold tracking-tight">
            {pct === null ? '--' : `${Math.round(pct)}%`}
          </p>
        )}

        <div
          className="bg-muted mt-3 h-2 w-full overflow-hidden rounded-full"
          role="meter"
          aria-valuenow={pct ?? undefined}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={label}
        >
          <div
            className="h-full rounded-full transition-[width] duration-500"
            style={{ width: `${pct ?? 0}%`, backgroundColor: fill }}
          />
        </div>

        {hint && <p className="text-muted-foreground mt-2 text-xs">{hint}</p>}
      </CardContent>
    </Card>
  )
}
