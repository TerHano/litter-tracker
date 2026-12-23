import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import type {
  DailyVisits,
  HourlyVisits,
  WeeklyVisits,
  WeightReading,
  WeightTrend,
} from '@/lib/api'
import {
  dateTime,
  fullDay,
  hourLabel,
  hourTick,
  rollingMean,
  shortDay,
  shortDayFromMs,
} from '@/lib/format'
import { barSizeFor } from '@/lib/levels'

/**
 * Every plot that touches Recharts, in one module.
 *
 * Recharts is the single largest thing in the bundle, and nothing above the
 * fold needs it -- so it is loaded on demand rather than before the first
 * paint. One module rather than one per chart on purpose: the three charts
 * then share a single chunk, so the library is fetched once instead of being
 * duplicated across three, and the cards resolve together instead of popping
 * in one at a time.
 *
 * The rule for what lives here: anything that renders a chart, plus the
 * derived values only the chart uses. Everything a card shows around the plot
 * -- titles, headline figures, range controls, error and empty states --
 * stays eager, so the page is complete and interactive while this arrives.
 */

export const MEAN_WINDOW = 7

const dayConfig = {
  visits: { label: 'Visits', color: 'var(--chart-1)' },
  mean: { label: `${MEAN_WINDOW}-day average`, color: 'var(--chart-2)' },
} satisfies ChartConfig

const weekConfig = {
  visits: { label: 'Visits', color: 'var(--chart-1)' },
} satisfies ChartConfig

const hourConfig = {
  visits: { label: 'Visits', color: 'var(--chart-1)' },
} satisfies ChartConfig

const weightConfig = {
  weight: { label: 'Weight (lb)', color: 'var(--chart-1)' },
} satisfies ChartConfig

// --- Visits by day -------------------------------------------------------

export function DayPlot({ data }: { data: DailyVisits[] | undefined }) {
  const rows = useMemo(() => {
    if (!data) return []
    const means = rollingMean(data, MEAN_WINDOW, (d) => d.visits)
    return data.map((d, i) => ({
      ...d,
      mean: means[i] === null ? null : Math.round(means[i]! * 10) / 10,
    }))
  }, [data])

  const hasMean = rows.some((r) => r.mean !== null)

  if (rows.length === 0) {
    return (
      <div className="text-muted-foreground flex h-[260px] items-center justify-center text-sm">
        No visits recorded yet.
      </div>
    )
  }

  return (
    <ChartContainer config={dayConfig} className="h-[260px] w-full">
      <ComposedChart data={rows} margin={{ left: -16, right: 8, top: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="day"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={shortDay}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={44}
          allowDecimals={false}
          tickMargin={4}
        />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.45 }}
          content={
            <ChartTooltipContent labelFormatter={(label) => fullDay(String(label))} />
          }
        />
        {hasMean && <ChartLegend content={<ChartLegendContent />} />}
        <Bar
          dataKey="visits"
          fill="var(--color-visits)"
          radius={[4, 4, 0, 0]}
          maxBarSize={barSizeFor(rows.length)}
          isAnimationActive={false}
        />
        {hasMean && (
          <Line
            dataKey="mean"
            type="monotone"
            stroke="var(--color-mean)"
            strokeWidth={2}
            strokeLinecap="round"
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        )}
      </ComposedChart>
    </ChartContainer>
  )
}

// --- Visits by week ------------------------------------------------------

export function WeekPlot({ data }: { data: WeeklyVisits[] | undefined }) {
  const rows = data ?? []

  if (rows.length === 0) {
    return (
      <div className="text-muted-foreground flex h-[260px] items-center justify-center text-sm">
        No visits recorded yet.
      </div>
    )
  }

  return (
    <ChartContainer config={weekConfig} className="h-[260px] w-full">
      <BarChart data={rows} margin={{ left: -16, right: 8, top: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="weekStart"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={24}
          tickFormatter={shortDay}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={44}
          allowDecimals={false}
          tickMargin={4}
        />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.45 }}
          content={
            <ChartTooltipContent
              labelFormatter={(_label, payload) => {
                const row = payload?.[0]?.payload as WeeklyVisits | undefined
                if (!row) return ''
                const start = `Week of ${fullDay(row.weekStart)}`
                return row.isPartial
                  ? `${start} — partial, ${row.daysCovered} of 7 days`
                  : start
              }}
            />
          }
        />
        <Bar
          dataKey="visits"
          radius={[4, 4, 0, 0]}
          maxBarSize={barSizeFor(rows.length)}
          isAnimationActive={false}
        >
          {/* Partial weeks are faded so a short bar reads as "less data",
              not "fewer visits". The tooltip and the table state the
              coverage in words, so meaning never rests on opacity alone. */}
          {rows.map((row) => (
            <Cell
              key={row.weekStart}
              fill="var(--color-visits)"
              fillOpacity={row.isPartial ? 0.35 : 1}
            />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}

// --- Time of day ---------------------------------------------------------

const HOURLY_TICKS = [0, 3, 6, 9, 12, 15, 18, 21]

export function HourlyPlot({ data }: { data: HourlyVisits[] | undefined }) {
  const rows = data ?? []

  if (rows.length === 0) {
    return (
      <div className="text-muted-foreground flex h-[220px] items-center justify-center text-sm">
        No time-of-day data yet.
      </div>
    )
  }

  return (
    <ChartContainer config={hourConfig} className="h-[220px] w-full">
      <BarChart data={rows} margin={{ left: -16, right: 8, top: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="hour"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          ticks={HOURLY_TICKS}
          minTickGap={18}
          tickFormatter={(h) => hourTick(Number(h))}
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={44}
          allowDecimals={false}
          tickMargin={4}
        />
        <ChartTooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.45 }}
          content={
            <ChartTooltipContent
              // Read the hour off the row, not off `label`: shadcn's
              // tooltip only forwards the raw label when it is a string,
              // and substitutes the series name otherwise -- which for a
              // numeric axis produced "NaN AM".
              labelFormatter={(_label, payload) => {
                const hour = (payload?.[0]?.payload as HourlyVisits | undefined)?.hour
                if (typeof hour !== 'number') return ''
                // A bar is a one-hour bucket, so label it as a range.
                return `${hourLabel(hour)} – ${hourLabel((hour + 1) % 24)}`
              }}
            />
          }
        />
        <Bar
          dataKey="visits"
          fill="var(--color-visits)"
          radius={[4, 4, 0, 0]}
          maxBarSize={barSizeFor((data ?? []).length)}
          isAnimationActive={false}
        />
      </BarChart>
    </ChartContainer>
  )
}

// --- Weight --------------------------------------------------------------

/** Rows carry the parsed timestamp the numeric axis plots against; the card
 *  derives them for its own headline figures and passes them straight through
 *  rather than parsing the same readings twice. */
export type WeightRow = WeightReading & { t: number }

export function WeightPlot({
  rows,
  bands,
  showCritical = false,
}: {
  rows: WeightRow[]
  /** Clinical reference lines, already gated on a real baseline existing. */
  bands: WeightTrend | undefined
  /** Whether to draw and include the -10% critical line in the y-domain. */
  showCritical?: boolean
}) {
  // One tick per distinct local day, thinned to at most six, so a label can
  // never repeat regardless of how many readings land in a day.
  const ticks = useMemo(() => {
    const days = [...new Set(rows.map((r) => new Date(r.t).toDateString()))]
      .map((s) => new Date(s).getTime())
      .sort((a, b) => a - b)
    const step = Math.max(1, Math.ceil(days.length / 6))
    return days.filter((_, i) => i % step === 0)
  }, [rows])

  // Pad the time domain when there is only one reading; otherwise dataMin ===
  // dataMax collapses the axis and hides the single point.
  const xDomain = useMemo((): [number | 'dataMin', number | 'dataMax'] => {
    if (rows.length === 1) {
      const halfDay = 12 * 60 * 60 * 1000
      return [rows[0].t - halfDay, rows[0].t + halfDay]
    }
    return ['dataMin', 'dataMax']
  }, [rows])

  // Keep the active reference bands inside the visible range; otherwise a
  // healthy cat's chart clips the very line that gives the numbers meaning.
  const yDomain = useMemo(() => {
    const floorBand = showCritical
      ? (bands?.criticalBelow ?? bands?.warnBelow ?? null)
      : (bands?.warnBelow ?? null)
    return ([dataMin, dataMax]: readonly [number, number]) =>
      [
        (floorBand === null ? dataMin : Math.min(dataMin, floorBand)) - 0.15,
        dataMax + 0.3,
      ] as [number, number]
  }, [bands?.criticalBelow, bands?.warnBelow, showCritical])

  return (
    <ChartContainer config={weightConfig} className="h-[240px] w-full">
      <AreaChart data={rows} margin={{ left: -8, right: 8, top: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={xDomain}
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
        {/* Clinical reference bands. Drawn only against a real baseline --
            a band anchored to seven days of data would imply a precision that
            isn't there. Labels live in the card legend below the plot so they
            never collide with the line on narrow viewports. */}
        {bands?.baselineMedian != null && (
          <ReferenceLine
            y={bands.baselineMedian}
            stroke="var(--muted-foreground)"
            strokeDasharray="4 4"
          />
        )}
        {bands?.baselineMedian != null && bands.warnBelow != null && (
          <ReferenceLine
            y={bands.warnBelow}
            stroke="var(--status-warning)"
            strokeDasharray="4 4"
          />
        )}
        {showCritical &&
          bands?.baselineMedian != null &&
          bands.criticalBelow != null && (
            <ReferenceLine
              y={bands.criticalBelow}
              stroke="var(--status-critical)"
              strokeDasharray="4 4"
            />
          )}
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_label, payload) =>
                payload?.[0]
                  ? dateTime((payload[0].payload as WeightReading).recordedAt)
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
          // A single reading has no line segment to draw, so give it a visible point.
          dot={
            rows.length === 1
              ? {
                  r: 4,
                  fill: 'var(--color-weight)',
                  stroke: 'var(--card)',
                  strokeWidth: 2,
                }
              : false
          }
          activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)' }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  )
}
