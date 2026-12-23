import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { CardToolbar } from '@/components/CardToolbar'
import { ChartRangeSelect } from '@/components/ChartRangeSelect'
import { WidgetError } from '@/components/WidgetError'
import { DayPlot, PlotFallback, WeekPlot } from '@/components/charts/lazy'
import { useVisitsDaily, useVisitsWeekly } from '@/hooks/useLitterData'
import type { DailyVisits, WeeklyVisits } from '@/lib/api'
import { fullDay } from '@/lib/format'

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

type Granularity = 'day' | 'week'

interface Props {
  robotId: string | undefined
  /** The robots query failed, so robotId will never arrive and the dependent
   *  queries stay disabled -- which otherwise shows as a skeleton forever. */
  unavailable?: boolean
  onRetry?: () => void
}

/**
 * Visits over time at two granularities. Day shows one bar per day with a
 * rolling mean; Week shows the total for each calendar week.
 *
 * The two are not the same measure -- a weekly total is roughly seven times a
 * daily count -- so each tab keeps its own y-axis and its own range control
 * rather than pretending to be a single continuous view.
 */
export function VisitsChart({ robotId, unavailable, onRetry }: Props) {
  const [granularity, setGranularity] = useState<Granularity>('day')
  const [dayRange, setDayRange] = useState('30')
  const [weekRange, setWeekRange] = useState('12')

  const days = Number(dayRange)
  const weeks = Number(weekRange)

  const isWeek = granularity === 'week'
  // Only fetch and poll the active tab so the hidden granularity does not
  // burn requests in the background.
  const daily = useVisitsDaily(robotId, days, !isWeek)
  const weekly = useVisitsWeekly(robotId, weeks, isWeek)
  const active = isWeek ? weekly : daily
  const failed = unavailable || active.isError

  return (
    <Card>
      <CardToolbar
        title="Visits over time"
        icon={CalendarDays}
        description={
          failed ? (
            'Unavailable'
          ) : isWeek ? (
            <WeekDescription data={weekly.data} loading={weekly.isPending} weeks={weeks} />
          ) : (
            <DayDescription data={daily.data} loading={daily.isPending} days={days} />
          )
        }
        actions={
          <>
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
          </>
        }
      />
      <CardContent>
        {failed ? (
          <WidgetError
            what="visit history"
            onRetry={unavailable ? onRetry : () => active.refetch()}
            height="h-[260px]"
          />
        ) : isWeek ? (
          <WeekChart data={weekly.data} loading={weekly.isPending} />
        ) : (
          <DayChart data={daily.data} loading={daily.isPending} />
        )}
      </CardContent>
    </Card>
  )
}

// --- Day ---------------------------------------------------------------

function DayDescription({
  data,
  loading,
  days,
}: {
  data: DailyVisits[] | undefined
  loading: boolean
  days: number
}) {
  if (loading) return <>Loading…</>
  if (!data || data.length === 0) return <>No visits recorded yet.</>
  const total = data.reduce((sum, r) => sum + r.visits, 0)
  return data.length < days ? (
    <>
      {total} visits since {fullDay(data[0].day)} — all the history collected so far.
    </>
  ) : (
    <>
      {total} visits over the last {days} days. Days with no visits show as zero, not gaps.
    </>
  )
}

function DayChart({
  data,
  loading,
}: {
  data: DailyVisits[] | undefined
  loading: boolean
}) {
  if (loading) return <Skeleton className="h-[260px] w-full" />

  return (
    <PlotFallback height="h-[260px]">
      <DayPlot data={data} />
    </PlotFallback>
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
        No complete week yet — every bar covers fewer than 7 days, so the totals are
        not comparable.
      </>
    )
  }

  const avg = complete.reduce((sum, w) => sum + w.visits, 0) / complete.length
  return (
    <>
      Averaging {avg.toFixed(0)} visits per complete week over the last {weeks} weeks.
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
    <PlotFallback height="h-[260px]">
      <WeekPlot data={data} />
    </PlotFallback>
  )
}
