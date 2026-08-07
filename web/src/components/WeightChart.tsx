import { Scale } from 'lucide-react'
import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import type { WeightReading, WeightTrend } from '@/lib/api'
import { dateTime, shortDayFromMs } from '@/lib/format'
import { medianOverLastDays } from '@/lib/stats'
import { ChartDataTable } from '@/components/ChartDataTable'
import { WidgetError } from '@/components/WidgetError'

const config = {
  weight: { label: 'Weight (lb)', color: 'var(--chart-1)' },
} satisfies ChartConfig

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
  // A numeric time axis, not a category axis. With categories Recharts picks
  // ticks by index, so several readings on one day produced repeated labels
  // ("Jul 29, Jul 29"). Positions now reflect real elapsed time.
  const rows = useMemo(
    () => (data ?? []).map((d) => ({ ...d, t: Date.parse(d.recordedAt) })),
    [data],
  )

  // One tick per distinct local day, thinned to at most six, so a label can
  // never repeat regardless of how many readings land in a day.
  const ticks = useMemo(() => {
    const days = [
      ...new Set(rows.map((r) => new Date(r.t).toDateString())),
    ]
      .map((s) => new Date(s).getTime())
      .sort((a, b) => a - b)
    const step = Math.max(1, Math.ceil(days.length / 6))
    return days.filter((_, i) => i % step === 0)
  }, [rows])

  // Keep the warn band inside the visible range; otherwise a healthy cat's
  // chart clips the very line that gives the numbers meaning.
  // Bands only exist once the baseline does.
  const bands = hasBaseline ? trend : undefined

  const yDomain = useMemo(() => {
    const warn = (hasBaseline ? trend?.warnBelow : null) ?? null
    return ([dataMin, dataMax]: readonly [number, number]) =>
      [
        (warn === null ? dataMin : Math.min(dataMin, warn)) - 0.15,
        dataMax + 0.3,
      ] as [number, number]
  }, [trend?.warnBelow, hasBaseline])

  // Headline figures. The median window is 30 days for display, deliberately
  // wider than the 7-day median the health signals use for their clinical
  // thresholds -- this one answers "what does he weigh lately", not "has he
  // dropped 5%".
  const MEDIAN_WINDOW_DAYS = 30
  const latest = rows[rows.length - 1]
  const median30 = medianOverLastDays(data ?? [], MEDIAN_WINDOW_DAYS)

  const first = rows[0]?.weight
  const last = rows[rows.length - 1]?.weight
  const change = first !== undefined && last !== undefined ? last - first : null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Scale className="text-muted-foreground size-4" aria-hidden />{petName ? `${petName}'s weight` : 'Weight'}</CardTitle>
        <CardDescription>
          {loading
            ? 'Loading…'
            : rows.length === 0
              ? 'No weight readings yet.'
              : change === null
                ? `${rows.length} readings.`
                : `${change >= 0 ? '+' : ''}${change.toFixed(2)} lb across ${rows.length} readings. Scale is zoomed to the observed range.`}
        </CardDescription>
      </CardHeader>
      {!loading && rows.length > 0 && (
        <div className="flex flex-wrap gap-x-10 gap-y-3 px-6">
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
        ) : (
          <>
          <ChartContainer config={config} className="h-[240px] w-full">
            <AreaChart data={rows} margin={{ left: -8, right: 8, top: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="t"
                type="number"
                scale="time"
                domain={['dataMin', 'dataMax']}
                ticks={ticks}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={(t) => shortDayFromMs(Number(t))}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={52}
                domain={yDomain}
                tickFormatter={(v) => `${Number(v).toFixed(1)}`}
                tickMargin={4}
              />
              {/* Clinical reference bands. Drawn only against a real
                  baseline -- a band anchored to seven days of data would
                  imply a precision that isn't there. */}
              {bands?.baselineMedian != null && (
                <ReferenceLine
                  y={bands.baselineMedian}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="4 4"
                  label={{
                    value: `baseline ${bands.baselineMedian.toFixed(2)}`,
                    position: 'insideTopLeft',
                    fill: 'var(--muted-foreground)',
                    fontSize: 11,
                  }}
                />
              )}
              {bands?.baselineMedian != null && bands.warnBelow != null && (
                <ReferenceLine
                  y={bands.warnBelow}
                  stroke="var(--status-warning)"
                  strokeDasharray="4 4"
                  label={{
                    value: `-5% ${bands.warnBelow.toFixed(2)}`,
                    position: 'insideBottomLeft',
                    fill: 'var(--status-warning)',
                    fontSize: 11,
                  }}
                />
              )}
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(_label, payload) =>
                      payload?.[0]
                        ? dateTime(
                            (payload[0].payload as WeightReading).recordedAt,
                          )
                        : ''
                    }
                  />
                }
              />
              <Area
                dataKey="weight"
                type="monotone"
                stroke="var(--color-weight)"
                strokeWidth={2}
                strokeLinecap="round"
                // A wash, not a saturated block.
                fill="var(--color-weight)"
                fillOpacity={0.1}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)' }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ChartContainer>
          <ChartDataTable
            caption="Weight readings over time"
            columns={['Recorded', 'Weight (lb)']}
            rows={rows.map((r) => [dateTime(r.recordedAt), r.weight.toFixed(2)])}
          />
          </>
        )}
      </CardContent>
    </Card>
  )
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
