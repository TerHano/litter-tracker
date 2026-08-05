import { Cat, Circle } from "lucide-react";
import { EventsTable } from "@/components/EventsTable";
import { HealthSignalsPanel } from "@/components/HealthSignalsPanel";
import { IngestHealthBanner } from "@/components/IngestHealthBanner";
import { LevelMeter } from "@/components/LevelMeter";
import { StatTile } from "@/components/StatTile";
import { VisitsChart } from "@/components/VisitsChart";
import { VisitsHourlyChart } from "@/components/VisitsHourlyChart";
import { WeightChart } from "@/components/WeightChart";
import {
  useEvents,
  useHealthSignals,
  usePets,
  useRobots,
  useSummary,
  useWeights,
} from "@/hooks/useLitterData";
import { dateTime, daysSinceLabel, shortDay } from "@/lib/format";

export function Dashboard() {
  const robots = useRobots();
  const pets = usePets();
  const robotId = robots.data?.[0]?.id;
  const pet = pets.data?.[0];

  const summary = useSummary(robotId);
  const weights = useWeights(pet?.id);
  const events = useEvents(robotId);
  const health = useHealthSignals(robotId);

  const s = summary.data;
  const visitsDelta =
    s && s.sevenDayAverageVisits !== null
      ? {
          value: s.visitsToday - s.sevenDayAverageVisits,
          label: "vs 7-day avg",
        }
      : null;

  return (
    <div className="bg-background min-h-svh">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Cat className="size-6" aria-hidden />
              {pet?.name ? `${pet.name}'s Litter Box` : "Litter tracker"}
            </h1>
            <div className="text-muted-foreground flex items-center gap-2 text-sm">
              <span>
                {s?.robotName ?? robots.data?.[0]?.name ?? "Litter-Robot"}
              </span>
              {s?.isOnline !== null && s?.isOnline !== undefined && (
                <>
                  <span aria-hidden>·</span>
                  <span className="flex items-center gap-1.5">
                    <Circle
                      className="size-2 fill-current"
                      style={{
                        color: s.isOnline
                          ? "var(--status-good)"
                          : "var(--status-critical)",
                      }}
                      aria-hidden
                    />
                    {s.isOnline ? (s.statusText ?? "Online") : "Offline"}
                  </span>
                </>
              )}
            </div>
          </div>
        </header>

        <IngestHealthBanner />

        <section
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Current status"
        >
          <StatTile
            label="Visits today"
            value={s?.visitsToday ?? "--"}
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
            label="Drawer emptied"
            value={
              s?.drawerEmptiedAt ? daysSinceLabel(s.drawerEmptiedAt) : "Not seen"
            }
            hint={
              s?.drawerEmptiedAt
                ? `Last emptied ${dateTime(s.drawerEmptiedAt)}`
                : s?.stateHistoryFrom
                  ? `No emptying since monitoring began ${shortDay(
                      s.stateHistoryFrom.slice(0, 10),
                    )}`
                  : undefined
            }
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
            warnAt={50}
            criticalAt={80}
            loading={summary.isPending}
          />
        </section>

        <HealthSignalsPanel
          data={health.data}
          loading={health.isPending}
          petName={pet?.name}
        />

        {/* Each chart owns its own range now -- the useful window differs
            per chart, so a single page-level control fit none of them well. */}
        <VisitsChart robotId={robotId} />

        <div className="grid gap-6 lg:grid-cols-2">
          <VisitsHourlyChart robotId={robotId} />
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
  );
}
