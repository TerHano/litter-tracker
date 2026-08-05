import { Hourglass } from 'lucide-react'
import type { HealthSignals } from '@/lib/api'
import { fullDay } from '@/lib/format'

interface Props {
  data: HealthSignals | undefined
}

/**
 * One statement of the collecting-data phase, at the top of the page.
 *
 * Four separate widgets were each explaining that they lacked history. Every
 * one was accurate and the sum was deflating. Saying it once, with the
 * progress visible, tells the same truth and lets the widgets stay quiet.
 *
 * Disappears entirely once the baseline exists.
 */
export function BaselineProgress({ data }: Props) {
  if (!data || data.hasBaseline) return null

  const { daysOfHistory, baselineRequiredDays, baselineReadyOn } = data
  const pct = Math.min(100, (daysOfHistory / baselineRequiredDays) * 100)
  const remaining = Math.max(0, baselineRequiredDays - daysOfHistory)

  return (
    <div className="bg-muted/40 rounded-lg border px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Hourglass className="text-muted-foreground size-4" aria-hidden />
          Building baseline — day {daysOfHistory} of {baselineRequiredDays}
        </p>
        <p className="text-muted-foreground text-xs">
          {remaining === 0
            ? 'Ready now'
            : baselineReadyOn
              ? `Trend comparisons unlock ${fullDay(baselineReadyOn)}`
              : `${remaining} days to go`}
        </p>
      </div>
      <div
        className="bg-muted mt-2 h-1.5 w-full overflow-hidden rounded-full"
        role="progressbar"
        aria-valuenow={daysOfHistory}
        aria-valuemin={0}
        aria-valuemax={baselineRequiredDays}
        aria-label="Days of history collected"
      >
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${pct}%`, backgroundColor: 'var(--chart-1)' }}
        />
      </div>
      <p className="text-muted-foreground mt-2 text-xs">
        Visit clustering is watched from day one. Weight and frequency trends
        need a baseline before a change means anything.
      </p>
    </div>
  )
}
