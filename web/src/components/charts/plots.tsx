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
          cursor={false}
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
          cursor={false}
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

export function HourlyPlot({ data }: { data: HourlyVisits[] | undefined }) {
  return (
    <ChartContainer config={hourConfig} className="h-[220px] w-full">
      <BarChart data={data} margin={{ left: -16, right: 8, top: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="hour"
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          interval={2}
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
          cursor={false}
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
}: {
  rows: WeightRow[]
  /** Clinical reference lines, already gated on a real baseline existing. */
  bands: WeightTrend | undefined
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

  // Keep the warn band inside the visible range; otherwise a healthy cat's
  // chart clips the very line that gives the numbers meaning.
  const yDomain = useMemo(() => {
    const warn = bands?.warnBelow ?? null
    return ([dataMin, dataMax]: readonly [number, number]) =>
      [
        (warn === null ? dataMin : Math.min(dataMin, warn)) - 0.15,
        dataMax + 0.3,
      ] as [number, number]
  }, [bands?.warnBelow])

  return (
    <ChartContainer config={weightConfig} className="h-[240px] w-full">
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
          dot={false}
          activeDot={{ r: 4, strokeWidth: 2, stroke: 'var(--card)' }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  )
}
