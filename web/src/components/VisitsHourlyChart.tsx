import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Clock } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { CardToolbar } from '@/components/CardToolbar'
import { ChartDataTable } from '@/components/ChartDataTable'
import { ChartRangeSelect } from '@/components/ChartRangeSelect'
import { WidgetError } from '@/components/WidgetError'
import { useVisitsHourly } from '@/hooks/useLitterData'
import type { HourlyVisits } from '@/lib/api'
import { hourLabel, hourTick } from '@/lib/format'
import { barSizeFor } from '@/lib/levels'

const config = {
  visits: { label: 'Visits', color: 'var(--chart-1)' },
} satisfies ChartConfig

const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last year' },
]

interface Props {
  robotId: string | undefined
  /** See VisitsChart: the root query failed, so this will never load. */
  unavailable?: boolean
  onRetry?: () => void
}

/** Naming a single "busiest hour" is wrong whenever several hours tie -- and
 *  with sparse data ties are the norm, not the exception. Report every hour
 *  holding the maximum, and say so plainly when the peak isn't meaningful. */
function describePeak(data: HourlyVisits[] | undefined, days: number): string {
  if (!data || data.length === 0) return 'No data yet.'

  const max = Math.max(...data.map((d) => d.visits))
  if (max === 0) return `No visits recorded in the last ${days} days.`

  const peaks = data.filter((d) => d.visits === max)
  const window = `over the last ${days} days`
  const each = `${max} ${max === 1 ? 'visit' : 'visits'} each`

  if (peaks.length === 1) {
    return `Busiest hour is ${hourLabel(peaks[0].hour)} ${window}.`
  }

  // Past a handful of tied hours, listing them is noise -- and a "peak"
  // shared by six hours isn't a peak at all.
  if (peaks.length > 4) {
    return `No clear peak ${window} — ${peaks.length} hours tie at ${each}.`
  }

  const names = peaks.map((p) => hourLabel(p.hour))
  const list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `Busiest hours are ${list} ${window}, at ${each}.`
}

/** Single series comparing magnitude across a fixed set of buckets. One hue,
 *  no legend -- the title names the series. */
export function VisitsHourlyChart({ robotId, unavailable, onRetry }: Props) {
  // A time-of-day histogram wants as much history as it can get, so this one
  // defaults wider than the visits chart.
  const [range, setRange] = useState('30')
  const days = Number(range)
  const query = useVisitsHourly(robotId, days)
  const { data, isPending: loading } = query
  const failed = unavailable || query.isError
  const description = describePeak(data, days)

  return (
    <Card>
      <CardToolbar
        title="Time of day"
        icon={Clock}
        description={failed ? 'Unavailable' : loading ? 'Loading…' : description}
        actions={
          <ChartRangeSelect
            label="Time range"
            value={range}
            onChange={setRange}
            options={RANGES}
          />
        }
      />
      <CardContent>
        {failed ? (
          <WidgetError
            what="time-of-day data"
            onRetry={unavailable ? onRetry : () => query.refetch()}
          />
        ) : loading ? (
          <Skeleton className="h-[220px] w-full" />
        ) : (
          <>
          <ChartContainer config={config} className="h-[220px] w-full">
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
                      const hour = (payload?.[0]?.payload as HourlyVisits | undefined)
                        ?.hour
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
          <ChartDataTable
            caption="Cat visits by hour of day"
            columns={['Hour', 'Visits']}
            rows={(data ?? []).map((r) => [
              `${hourLabel(r.hour)} – ${hourLabel((r.hour + 1) % 24)}`,
              r.visits,
            ])}
          />
          </>
        )}
      </CardContent>
    </Card>
  )
}
