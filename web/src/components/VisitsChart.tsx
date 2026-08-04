import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { ChartRangeSelect } from '@/components/ChartRangeSelect'
import { useVisitsDaily, useVisitsWeekly } from '@/hooks/useLitterData'
import type { WeeklyVisits } from '@/lib/api'
import { fullDay, rollingMean, shortDay } from '@/lib/format'

const MEAN_WINDOW = 7

const DAY_RANGES = [
  { value: '14', label: 'Last 14 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
]

const WEEK_RANGES = [
  { value: '8', label: 'Last 8 weeks' },
  { value: '12', label: 'Last 12 weeks' },
  { value: '26', label: 'Last 26 weeks' },
  { value: '52', label: 'Last 52 weeks' },
]

const dayConfig = {
  visits: { label: 'Visits', color: 'var(--chart-1)' },
  mean: { label: `${MEAN_WINDOW}-day average`, color: 'var(--chart-2)' },
} satisfies ChartConfig

const weekConfig = {
  visits: { label: 'Visits', color: 'var(--chart-1)' },
} satisfies ChartConfig

type Granularity = 'day' | 'week'

interface Props {
  robotId: string | undefined
}

/**
 * Visits over time at two granularities. Day shows one bar per day with a
 * rolling mean; Week shows the total for each calendar week.
 *
 * The two are not the same measure -- a weekly total is roughly seven times a
 * daily count -- so each tab keeps its own y-axis and its own range control
 * rather than pretending to be a single continuous view.
 */
export function VisitsChart({ robotId }: Props) {
  const [granularity, setGranularity] = useState<Granularity>('day')
  const [dayRange, setDayRange] = useState('30')
  const [weekRange, setWeekRange] = useState('12')

  const days = Number(dayRange)
  const weeks = Number(weekRange)

  const daily = useVisitsDaily(robotId, days)
  const weekly = useVisitsWeekly(robotId, weeks)
  const isWeek = granularity === 'week'

  return (
    <Card>
      <CardHeader>
        <CardTitle>Visits over time</CardTitle>
        <CardDescription>
          {isWeek ? (
            <WeekDescription
              data={weekly.data}
              loading={weekly.isPending}
              weeks={weeks}
            />
          ) : (
            <DayDescription
              data={daily.data}
              loading={daily.isPending}
              days={days}
            />
          )}
        </CardDescription>
        <CardAction className="flex items-center gap-2">
          <Tabs
            value={granularity}
            onValueChange={(v) => setGranularity(v as Granularity)}
          >
            <TabsList>
              <TabsTrigger value="day">Day</TabsTrigger>
              <TabsTrigger value="week">Week</TabsTrigger>
            </TabsList>
          </Tabs>
          <ChartRangeSelect
            label="Time range"
            value={isWeek ? weekRange : dayRange}
            onChange={isWeek ? setWeekRange : setDayRange}
            options={isWeek ? WEEK_RANGES : DAY_RANGES}
          />
        </CardAction>
      </CardHeader>
      <CardContent>
        {isWeek ? (
          <WeekChart data={weekly.data} loading={weekly.isPending} />
        ) : (
          <DayChart data={daily.data} loading={daily.isPending} />
        )}
      </CardContent>
    </Card>
  )
}

// --- Day ---------------------------------------------------------------

function useDayRows(data: { day: string; visits: number }[] | undefined) {
  return useMemo(() => {
    if (!data) return []
    const means = rollingMean(data, MEAN_WINDOW, (d) => d.visits)
    return data.map((d, i) => ({
      ...d,
      mean: means[i] === null ? null : Math.round(means[i]! * 10) / 10,
    }))
  }, [data])
}

function DayDescription({
  data,
  loading,
  days,
}: {
  data: { day: string; visits: number }[] | undefined
  loading: boolean
  days: number
}) {
  if (loading) return <>Loading…</>
  if (!data || data.length === 0) return <>No visits recorded yet.</>
  const total = data.reduce((sum, r) => sum + r.visits, 0)
  return data.length < days ? (
    <>
      {total} visits since {fullDay(data[0].day)} — all the history collected so
      far.
    </>
  ) : (
    <>
      {total} visits over the last {days} days. Days with no visits show as
      zero, not gaps.
    </>
  )
}

function DayChart({
  data,
  loading,
}: {
  data: { day: string; visits: number }[] | undefined
  loading: boolean
}) {
  const rows = useDayRows(data)
  const hasMean = rows.some((r) => r.mean !== null)

  if (loading) return <Skeleton className="h-[260px] w-full" />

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
            <ChartTooltipContent
              labelFormatter={(label) => fullDay(String(label))}
            />
          }
        />
        {hasMean && <ChartLegend content={<ChartLegendContent />} />}
        <Bar
          dataKey="visits"
          fill="var(--color-visits)"
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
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

// --- Week --------------------------------------------------------------

function WeekDescription({
  data,
  loading,
  weeks,
}: {
  data: WeeklyVisits[] | undefined
  loading: boolean
  weeks: number
}) {
  if (loading) return <>Loading…</>
  if (!data || data.length === 0) return <>No visits recorded yet.</>

  const complete = data.filter((w) => !w.isPartial)
  const partialCount = data.length - complete.length

  if (complete.length === 0) {
    return (
      <>
        No complete week yet — every bar covers fewer than 7 days, so the totals
        are not comparable.
      </>
    )
  }

  const avg =
    complete.reduce((sum, w) => sum + w.visits, 0) / complete.length
  return (
    <>
      Averaging {avg.toFixed(0)} visits per complete week over the last {weeks}{' '}
      weeks.
      {partialCount > 0 &&
        ' Faded bars cover fewer than 7 days and total lower for that reason.'}
    </>
  )
}

function WeekChart({
  data,
  loading,
}: {
  data: WeeklyVisits[] | undefined
  loading: boolean
}) {
  if (loading) return <Skeleton className="h-[260px] w-full" />

  return (
    <ChartContainer config={weekConfig} className="h-[260px] w-full">
      <BarChart data={data} margin={{ left: -16, right: 8, top: 4 }}>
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
                // State the coverage rather than silently showing a low total.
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
          maxBarSize={40}
          isAnimationActive={false}
        >
          {/* Partial weeks are faded so a short bar reads as "less data",
              not "fewer visits". The tooltip states the coverage in words,
              so the meaning never rests on opacity alone. */}
          {(data ?? []).map((row) => (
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
