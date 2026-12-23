import type { ComponentType, ReactNode } from 'react'
import { AlertTriangle, Check, CircleAlert } from 'lucide-react'
import { useChangeKey } from '@/hooks/useMotion'
import { Card, CardContent } from '@/components/ui/card'
import {
  DEFAULT_CRITICAL_AT,
  DEFAULT_WARN_AT,
  levelSeverity,
  type LevelPolarity,
} from '@/lib/levels'
import { Skeleton } from '@/components/ui/skeleton'

interface LevelMeterProps {
  label: string
  /** Decorative scanning aid; severity is carried by the word and the fill. */
  icon?: ComponentType<{ className?: string }>
  /** 0-100. */
  value: number | null | undefined
  /**
   * 'low-is-bad'  -- litter level: running out is the problem.
   * 'high-is-bad' -- waste drawer: filling up is the problem.
   */
  polarity: LevelPolarity
  /** Thresholds on the badness scale (0 fine, 100 worst). For high-is-bad this
   *  is the displayed percentage; for low-is-bad it is 100 - percentage. */
  warnAt?: number
  criticalAt?: number
  /** Below the bar, so the bars of tiles in a row stay level with each other. */
  hint?: ReactNode
  loading?: boolean
}

/**
 * A single ratio against a limit -- a meter, not a one-slice pie or a one-bar
 * chart. The fill carries severity; the track is a lighter step of the same
 * ramp so state reads across the whole bar.
 */
export function LevelMeter({
  label,
  icon: Icon,
  value,
  polarity,
  warnAt = DEFAULT_WARN_AT,
  criticalAt = DEFAULT_CRITICAL_AT,
  hint,
  loading,
}: LevelMeterProps) {
  const pct = value === null || value === undefined ? null : Math.max(0, Math.min(100, value))
  const changeKey = useChangeKey(pct === null ? null : Math.round(pct))

  // Severity is derived from the value, so the color and the words below can
  // never disagree.
  const severity = levelSeverity(pct, polarity, warnAt, criticalAt)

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
    <Card className="gap-0 py-4 transition-shadow duration-200 hover:shadow-md">
      <CardContent className="px-4">
        {/* Wraps for the same reason StatTile's header does: two-up on a
            phone, "Waste drawer" and "Filling up" don't fit on one line. */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            {Icon && <Icon className="size-3.5" aria-hidden />}
            {label}
          </p>
          {/* Severity is stated in words as well as color -- never hue alone.
              The all-clear is the exception: a check reads faster than "OK",
              and the hidden word keeps it stated for screen readers. Warning
              and critical keep foreground ink for text contrast while pairing
              a status-tinted icon so they stand apart from "No reading". */}
          {loading ? null : severity === 'ok' ? (
            <span className="text-[var(--status-good)]">
              <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
              <span className="sr-only">{statusWord}</span>
            </span>
          ) : severity === 'warning' || severity === 'critical' ? (
            <span className="text-foreground flex items-center gap-1 text-xs font-medium">
              {severity === 'critical' ? (
                <CircleAlert
                  className="size-3.5 shrink-0"
                  style={{ color: 'var(--status-critical)' }}
                  aria-hidden
                />
              ) : (
                <AlertTriangle
                  className="size-3.5 shrink-0"
                  style={{ color: 'var(--status-warning)' }}
                  aria-hidden
                />
              )}
              {statusWord}
            </span>
          ) : (
            <span className="text-muted-foreground text-xs">{statusWord}</span>
          )}
        </div>

        {loading ? (
          <Skeleton className="mt-2 h-7 w-16 sm:h-8" />
        ) : (
          <p
            key={changeKey}
            className="lt-changed mt-1 text-2xl font-semibold tracking-tight sm:text-3xl"
          >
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

        {!loading && hint && (
          <div className="text-muted-foreground mt-2 text-xs">{hint}</div>
        )}
      </CardContent>
    </Card>
  )
}
