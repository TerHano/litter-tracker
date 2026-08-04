import { useState } from 'react'
import { Cat, Circle } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { EventsTable } from '@/components/EventsTable'
import { HealthSignalsPanel } from '@/components/HealthSignalsPanel'
import { IngestHealthBanner } from '@/components/IngestHealthBanner'
import { LevelMeter } from '@/components/LevelMeter'
import { StatTile } from '@/components/StatTile'
import { VisitsDailyChart } from '@/components/VisitsDailyChart'
import { VisitsHourlyChart } from '@/components/VisitsHourlyChart'
import { WeightChart } from '@/components/WeightChart'
import {
  useEvents,
  useHealthSignals,
  usePets,
  useRobots,
  useSummary,
  useVisitsDaily,
  useVisitsHourly,
  useWeights,
} from '@/hooks/useLitterData'
import { lbs } from '@/lib/format'

const RANGES = [
  { value: '14', label: 'Last 14 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last year' },
]

export function Dashboard() {
  const [range, setRange] = useState('30')
  const days = Number(range)

  const robots = useRobots()
  const pets = usePets()
  const robotId = robots.data?.[0]?.id
  const pet = pets.data?.[0]

  const summary = useSummary(robotId)
  const daily = useVisitsDaily(robotId, days)
  const hourly = useVisitsHourly(robotId, days)
  const weights = useWeights(pet?.id)
  const events = useEvents(robotId)
  const health = useHealthSignals(robotId)

  const s = summary.data
  const visitsDelta =
    s && s.sevenDayAverageVisits !== null
      ? { value: s.visitsToday - s.sevenDayAverageVisits, label: 'vs 7-day avg' }
      : null

  return (
    <div className="bg-background min-h-svh">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Cat className="size-6" aria-hidden />
              {pet?.name ? `${pet.name}'s litter box` : 'Litter tracker'}
            </h1>
            <div className="text-muted-foreground flex items-center gap-2 text-sm">
              <span>{s?.robotName ?? robots.data?.[0]?.name ?? 'Litter-Robot'}</span>
              {s?.isOnline !== null && s?.isOnline !== undefined && (
                <>
                  <span aria-hidden>·</span>
                  <span className="flex items-center gap-1.5">
                    <Circle
                      className="size-2 fill-current"
                      style={{
                        color: s.isOnline
                          ? 'var(--status-good)'
                          : 'var(--status-critical)',
                      }}
                      aria-hidden
                    />
                    {s.isOnline ? (s.statusText ?? 'Online') : 'Offline'}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Filters sit in one row above the charts. */}
          <Select value={range} onValueChange={setRange}>
            <SelectTrigger className="w-[160px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RANGES.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </header>

        <IngestHealthBanner />

        <section
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Current status"
        >
          <StatTile
            label="Visits today"
            value={s?.visitsToday ?? '--'}
            delta={visitsDelta}
            direction="neutral"
            hint={
              health.data && !health.data.hasBaseline
                ? `Baseline in ${health.data.baselineRequiredDays - health.data.daysOfHistory} days`
                : health.data?.frequency.baselineMeanPerDay != null
                  ? `Baseline ${health.data.frequency.baselineMeanPerDay.toFixed(1)}/day`
                  : undefined
            }
            loading={summary.isPending}
          />
          <StatTile
            label="Latest weight"
            value={lbs(s?.latestWeight)}
            hint={pet?.breed ?? undefined}
            loading={summary.isPending}
          />
          <LevelMeter
            label="Litter level"
            value={s?.litterLevel}
            polarity="low-is-bad"
            loading={summary.isPending}
          />
          <LevelMeter
            label="Waste drawer"
            value={s?.wasteDrawerLevel}
            polarity="high-is-bad"
            hint={
              s?.cyclesAfterDrawerFull !== null &&
              s?.cyclesAfterDrawerFull !== undefined
                ? `${s.cyclesAfterDrawerFull} cycles since emptied`
                : undefined
            }
            loading={summary.isPending}
          />
        </section>

        <HealthSignalsPanel
          data={health.data}
          loading={health.isPending}
          petName={pet?.name}
        />

        <VisitsDailyChart
          data={daily.data}
          loading={daily.isPending}
          days={days}
        />

        <div className="grid gap-6 lg:grid-cols-2">
          <VisitsHourlyChart
            data={hourly.data}
            loading={hourly.isPending}
            days={days}
          />
          <WeightChart
            data={weights.data}
            loading={weights.isPending}
            petName={pet?.name}
            trend={health.data?.weight}
          />
        </div>

        <EventsTable data={events.data} loading={events.isPending} />
      </div>
    </div>
  )
}
