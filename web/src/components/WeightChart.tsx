import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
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
import type { WeightReading } from '@/lib/api'
import { dateTime, shortDay } from '@/lib/format'

const config = {
  weight: { label: 'Weight', color: 'var(--chart-1)' },
} satisfies ChartConfig

interface Props {
  data: WeightReading[] | undefined
  loading: boolean
  petName?: string | null
}

/**
 * Trend over time, single series -- area for the wash, line for the value.
 * The y-axis is deliberately NOT zero-based: a cat's weight varies over a
 * narrow band, and anchoring to zero would flatten the signal that matters.
 * The axis labels make the range explicit so the scale can't mislead.
 */
export function WeightChart({ data, loading, petName }: Props) {
  const rows = (data ?? []).map((d) => ({ ...d, day: d.recordedAt.slice(0, 10) }))
  const first = rows[0]?.weight
  const last = rows[rows.length - 1]?.weight
  const change = first !== undefined && last !== undefined ? last - first : null

  return (
    <Card>
      <CardHeader>
        <CardTitle>{petName ? `${petName}'s weight` : 'Weight'}</CardTitle>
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
      <CardContent>
        {loading ? (
          <Skeleton className="h-[240px] w-full" />
        ) : (
          <ChartContainer config={config} className="h-[240px] w-full">
            <AreaChart data={rows} margin={{ left: -8, right: 8, top: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={32}
                tickFormatter={shortDay}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={52}
                domain={['dataMin - 0.3', 'dataMax + 0.3']}
                tickFormatter={(v) => `${Number(v).toFixed(1)}`}
                tickMargin={4}
              />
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
                    formatter={(value) => [`${Number(value).toFixed(2)} lb`, 'Weight']}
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
        )}
      </CardContent>
    </Card>
  )
}
