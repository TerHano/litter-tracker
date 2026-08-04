import { useMemo } from 'react'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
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
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import type { DailyVisits } from '@/lib/api'
import { fullDay, rollingMean, shortDay } from '@/lib/format'

const MEAN_WINDOW = 7

const config = {
  visits: { label: 'Visits', color: 'var(--chart-1)' },
  mean: { label: `${MEAN_WINDOW}-day average`, color: 'var(--chart-2)' },
} satisfies ChartConfig

interface Props {
  data: DailyVisits[] | undefined
  loading: boolean
  days: number
}

/**
 * Change over time for one measure. Bars carry the daily count; the rolling
 * mean rides on the same axis in the same unit, so this stays a single-scale
 * chart -- never a second y-axis.
 */
export function VisitsDailyChart({ data, loading, days }: Props) {
  const rows = useMemo(() => {
    if (!data) return []
    const means = rollingMean(data, MEAN_WINDOW, (d) => d.visits)
    return data.map((d, i) => ({ ...d, mean: means[i] }))
  }, [data])

  const total = rows.reduce((sum, r) => sum + r.visits, 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Visits per day</CardTitle>
        <CardDescription>
          {loading
            ? 'Loading…'
            : `${total} visits over the last ${days} days. Days with no visits show as zero, not gaps.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-[260px] w-full" />
        ) : (
          <ChartContainer config={config} className="h-[260px] w-full">
            <ComposedChart data={rows} margin={{ left: -16, right: 8, top: 4 }}>
              {/* Horizontal rules only: vertical ones add noise to a time axis. */}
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
                    formatter={(value, name) => {
                      const n = Number(value)
                      return [
                        name === 'mean' ? n.toFixed(1) : String(n),
                        config[name as keyof typeof config]?.label ?? name,
                      ]
                    }}
                  />
                }
              />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar
                dataKey="visits"
                fill="var(--color-visits)"
                // Rounded data-end, square at the baseline.
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
              />
              <Line
                dataKey="mean"
                type="monotone"
                stroke="var(--color-mean)"
                strokeWidth={2}
                strokeLinecap="round"
                dot={false}
                // The mean is null until the window fills; don't bridge that.
                connectNulls={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
