import { Scale } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { CardToolbar } from '@/components/CardToolbar'
import { ChartRangeSelect } from '@/components/ChartRangeSelect'
import type { WeightReading, WeightTrend } from '@/lib/api'
import { dateTime } from '@/lib/format'
import { medianOverLastDays } from '@/lib/stats'
import { WidgetError } from '@/components/WidgetError'
import { PlotFallback, WeightPlot } from '@/components/charts/lazy'

const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
]

interface Props {
  data: WeightReading[] | undefined
  loading: boolean
  petName?: string | null
  /** Baseline and clinical bands from /api/health-signals. */
  trend?: WeightTrend
  /** Whether the 28-day baseline actually exists. baselineMedian goes non-null
   *  as soon as one reading predates the 7-day window, which is far too little
   *  to anchor a clinical band -- and made the chart contradict the health
   *  signal sitting above it. */
  hasBaseline?: boolean
  isError?: boolean
  onRetry?: () => void
}

/**
 * Trend over time, single series -- area for the wash, line for the value.
 * The y-axis is deliberately NOT zero-based: a cat's weight varies over a
 * narrow band, and anchoring to zero would flatten the signal that matters.
 * The axis labels make the range explicit so the scale can't mislead.
 */
export function WeightChart({ data, loading, petName, trend, hasBaseline, isError, onRetry }: Props) {
  // Defaults to 7 days so recent movement stays legible and the y-axis stays
  // tight; 30 days is one click away using the same fetched readings so
  // slower drift can be inspected alongside the 28-day baseline.
  const [range, setRange] = useState('7')
  const days = Number(range)

  // A numeric time axis, not a category axis. With categories Recharts picks
  // ticks by index, so several readings on one day produced repeated labels
  // ("Jul 29, Jul 29"). Positions now reflect real elapsed time.
  const rows = useMemo(() => {
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000
    return (data ?? [])
      .map((d) => ({ ...d, t: Date.parse(d.recordedAt) }))
      .filter((d) => d.t >= cutoff)
  }, [data, days])

  // Bands only exist once the baseline does.
  const bands = hasBaseline ? trend : undefined

  // Only reveal the -10% critical line once weight actually approaches or
  // crosses the -5% watch threshold, so a healthy cat's y-axis stays focused.
  const showCritical = useMemo(() => {
    if (bands?.criticalBelow == null || bands?.warnBelow == null || rows.length === 0) {
      return false
    }
    const minWeight = Math.min(...rows.map((r) => r.weight))
    return minWeight <= bands.warnBelow
  }, [bands?.criticalBelow, bands?.warnBelow, rows])

  // Headline figures. The median window is 30 days for display, deliberately
  // wider than the 7-day median the health signals use for their clinical
  // thresholds -- this one answers "what does he weigh lately", not "has he
  // dropped 5%".
  const MEDIAN_WINDOW_DAYS = 30
  // From all readings, not just the plotted window, so a quiet week still shows
  // the last weigh-in.
  const latest = data?.[data.length - 1]
  const median30 = medianOverLastDays(data ?? [], MEDIAN_WINDOW_DAYS)

  const first = rows[0]?.weight
  const last = rows[rows.length - 1]?.weight
  const change = first !== undefined && last !== undefined ? last - first : null

  return (
    <Card>
      <CardToolbar
        title={petName ? `${petName}'s weight` : 'Weight'}
        icon={Scale}
        description={
          isError
            ? 'Unavailable'
            : loading
              ? 'Loading…'
              : rows.length === 0
                ? (data?.length ?? 0) > 0
                  ? `No readings in the last ${days} days.`
                  : 'No weight readings yet.'
                : `${changeSentence(change!, petName)} over the last ${days} days (${rows.length} reading${rows.length === 1 ? '' : 's'}). Scale is zoomed to the observed range.`
        }
        actions={
          <ChartRangeSelect
            label="Weight range"
            value={range}
            onChange={setRange}
            options={RANGES}
          />
        }
      />
      {!isError && !loading && latest && (
        <div className="flex flex-wrap gap-x-10 gap-y-3 px-4">
          <Figure
            label="Latest"
            value={latest ? `${latest.weight.toFixed(2)} lb` : '--'}
            hint={latest ? dateTime(latest.recordedAt) : undefined}
          />
          <Figure
            label={`${MEDIAN_WINDOW_DAYS}-day median`}
            value={median30.value === null ? '--' : `${median30.value.toFixed(2)} lb`}
            hint={
              median30.count === 0
                ? 'no readings in window'
                : `${median30.count} reading${median30.count === 1 ? '' : 's'}`
            }
          />
        </div>
      )}
      <CardContent>
        {isError ? (
          <WidgetError
            what="weight history"
            onRetry={onRetry}
            height="h-[240px]"
          />
        ) : loading ? (
          <Skeleton className="h-[240px] w-full" />
        ) : rows.length === 0 ? (
          <div className="text-muted-foreground flex h-[240px] items-center justify-center text-center text-sm">
            {(data?.length ?? 0) > 0
              ? `No readings recorded in the last ${days} days.`
              : 'Weight readings will appear here once the unit weighs your cat.'}
          </div>
        ) : (
          <>
            <PlotFallback height="h-[240px]">
              <WeightPlot rows={rows} bands={bands} showCritical={showCritical} />
            </PlotFallback>
            {bands?.baselineMedian != null && (
              <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs tabular-nums">
                <span className="flex items-center gap-1.5">
                  <span
                    className="inline-block w-4 border-t-2 border-dashed"
                    style={{ borderColor: 'var(--muted-foreground)' }}
                    aria-hidden
                  />
                  Baseline {bands.baselineMedian.toFixed(2)} lb
                </span>
                {bands.warnBelow != null && (
                  <span className="flex items-center gap-1.5">
                    <span
                      className="inline-block w-4 border-t-2 border-dashed"
                      style={{ borderColor: 'var(--status-warning)' }}
                      aria-hidden
                    />
                    −5% watch {bands.warnBelow.toFixed(2)} lb
                  </span>
                )}
                {showCritical && bands.criticalBelow != null && (
                  <span className="flex items-center gap-1.5">
                    <span
                      className="inline-block w-4 border-t-2 border-dashed"
                      style={{ borderColor: 'var(--status-critical)' }}
                      aria-hidden
                    />
                    −10% alert {bands.criticalBelow.toFixed(2)} lb
                  </span>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * The change as a sentence rather than a signed number: "Sunny lost 0.35 lb"
 * reads at a glance, where "-0.35 lb" makes you parse the sign. Rounded before
 * choosing the verb, so a change that displays as 0.00 is never "lost 0.00".
 */
function changeSentence(change: number, petName?: string | null) {
  const amount = Math.abs(change).toFixed(2)
  if (amount === '0.00') return `${petName || 'Weight'} held steady`
  if (!petName) return `Weight ${change > 0 ? 'up' : 'down'} ${amount} lb`
  return `${petName} ${change > 0 ? 'gained' : 'lost'} ${amount} lb`
}

/** A labelled headline number. Proportional figures, not tabular: these are
 *  standalone values, not a column that has to align. */
function Figure({
  label,
  value,
  hint,
}: {
  label: string
  value: string
  hint?: string
}) {
  return (
    <div>
      <p className="text-muted-foreground text-xs font-medium">{label}</p>
      <p className="text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
    </div>
  )
}
