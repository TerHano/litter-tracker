import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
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
import type { HourlyVisits } from '@/lib/api'
import { hourLabel, hourTick } from '@/lib/format'

const config = {
  visits: { label: 'Visits', color: 'var(--chart-1)' },
} satisfies ChartConfig

interface Props {
  data: HourlyVisits[] | undefined
  loading: boolean
  days: number
}

/** Single series comparing magnitude across a fixed set of buckets. One hue,
 *  no legend -- the title names the series. */
export function VisitsHourlyChart({ data, loading, days }: Props) {
  const peak = data?.reduce(
    (best, row) => (row.visits > best.visits ? row : best),
    { hour: 0, visits: -1 },
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Time of day</CardTitle>
        <CardDescription>
          {loading
            ? 'Loading…'
            : peak && peak.visits > 0
              ? `Busiest hour is ${hourLabel(peak.hour)} over the last ${days} days.`
              : `No visits recorded in the last ${days} days.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-[220px] w-full" />
        ) : (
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
                    formatter={(value) => [String(value), 'Visits']}
                  />
                }
              />
              <Bar
                dataKey="visits"
                fill="var(--color-visits)"
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
              />
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
