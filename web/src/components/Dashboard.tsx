import { useEffect, useState } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import {
  Cat,
  Circle,
  Container,
  Footprints,
  Layers,
  LogOut,
  Recycle,
  RefreshCw,
  Settings,
  Trash2,
} from "lucide-react";
import { BaselineProgress } from "@/components/BaselineProgress";
import { DrawerForecastTile } from "@/components/DrawerForecastTile";
import { EventsTable } from "@/components/EventsTable";
import { HealthSignalsPanel } from "@/components/HealthSignalsPanel";
import { IngestHealthBanner } from "@/components/IngestHealthBanner";
import { LevelMeter } from "@/components/LevelMeter";
import { NotificationSettings } from "@/components/NotificationSettings";
import { StatTile } from "@/components/StatTile";
import { VisitsChart } from "@/components/VisitsChart";
import { VisitsHourlyChart } from "@/components/VisitsHourlyChart";
import { WeightChart } from "@/components/WeightChart";
import { Button } from "@/components/ui/button";
import { useSession, useSignOut } from "@/hooks/useAuth";
import {
  useDrawerForecast,
  useEvents,
  useHealthSignals,
  usePets,
  useRobots,
  useSummary,
  useWeights,
} from "@/hooks/useLitterData";
import {
  dateTime,
  daysSinceLabel,
  monthDayYear,
  shortDay,
} from "@/lib/format";

export function Dashboard() {
  // A view flag rather than a router: the app is one screen plus this, and a
  // router would be more dependency than the second screen is worth.
  const [showSettings, setShowSettings] = useState(false);
  const session = useSession();
  const signOut = useSignOut();
  const refresh = useManualRefresh();
  const robots = useRobots();
  const pets = usePets();
  const robotId = robots.data?.[0]?.id;
  const pet = pets.data?.[0];

  const summary = useSummary(robotId);
  const weights = useWeights(pet?.id);
  const events = useEvents(robotId);
  const health = useHealthSignals(robotId);
  const drawer = useDrawerForecast(robotId);

  const summaryFailed = summary.isError || robots.isError;
  const s = summary.data;
  const visitsDelta =
    s && s.sevenDayAverageVisits !== null
      ? {
          value: s.visitsToday - s.sevenDayAverageVisits,
          label: "vs 7-day avg",
        }
      : null;

  // Whisker's scoops-saved counter tracks the cycle count exactly on current
  // firmware. Showing the same number twice reads as a bug, so it only earns
  // its place in the caption when the two have diverged.
  const scoopsSaved =
    s && s.scoopsSavedCount !== null && s.scoopsSavedCount !== s.cycleCount
      ? s.scoopsSavedCount
      : null;

  if (showSettings) {
    return <NotificationSettings onBack={() => setShowSettings(false)} />;
  }

  return (
    <div className="lt-safe bg-background min-h-svh">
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

          <div className="flex items-center gap-1">
            {/* Installed to the home screen there is no browser reload, so
                without this a stale number has no recourse at all. */}
            <Button
              variant="ghost"
              className="min-w-11 sm:min-w-0"
              onClick={refresh.run}
              aria-label="Refresh"
            >
              <RefreshCw
                data-icon="inline-start"
                className={refresh.spinning ? "animate-spin" : undefined}
                aria-hidden
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>

            <Button
              variant="ghost"
              className="min-w-11 sm:min-w-0"
              onClick={() => setShowSettings(true)}
              aria-label="Notification settings"
            >
              <Settings data-icon="inline-start" aria-hidden />
              <span className="hidden sm:inline">Settings</span>
            </Button>

            {/* Absent when the API runs with no password configured, which it
                only does in development -- there would be nothing to sign out of. */}
            {session.data?.authRequired && (
              <Button
                variant="ghost"
                className="min-w-11 sm:min-w-0"
                onClick={() => signOut.mutate()}
                disabled={signOut.isPending}
                aria-label="Sign out"
              >
                <LogOut data-icon="inline-start" aria-hidden />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            )}
          </div>
        </header>

        {/* Entrance stagger. Mount-only -- nothing here replays on the
            one-minute refetch. */}
        <IngestHealthBanner />

        <div className="lt-enter" style={{ animationDelay: "60ms" }}>
          <BaselineProgress data={health.data} />
        </div>

        {/* Three across rather than four: six tiles fill two even rows, where
            four columns would leave a ragged pair stranded on the second. */}
        <section
          className="lt-enter grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          style={{ animationDelay: "160ms" }}
          aria-label="Current status"
        >
          <StatTile
            label="Visits today"
            icon={Footprints}
            value={s?.visitsToday ?? "--"}
            delta={visitsDelta}
            direction="neutral"
            hint={
              health.data?.frequency.baselineMeanPerDay != null
                ? `Baseline ${health.data.frequency.baselineMeanPerDay.toFixed(1)}/day`
                : undefined
            }
            loading={summary.isPending && !summaryFailed}
          />
          <StatTile
            label="Clean cycles"
            icon={Recycle}
            value={s?.cycleCount?.toLocaleString() ?? "--"}
            delta={
              s ? { value: s.cyclesLastSevenDays, label: "in the last 7 days" } : null
            }
            direction="neutral"
            hint={
              // The odometer is the unit's own lifetime count, so it reaches
              // back past the start of collection to setup day.
              s?.setupDate
                ? `${scoopsSaved ? `${scoopsSaved.toLocaleString()} scoops saved · ` : ""}Since ${monthDayYear(s.setupDate)}`
                : undefined
            }
            loading={summary.isPending && !summaryFailed}
          />
          <StatTile
            label="Drawer emptied"
            icon={Trash2}
            value={
              s?.drawerEmptiedAt ? daysSinceLabel(s.drawerEmptiedAt) : "Not seen"
            }
            hint={
              s?.drawerEmptiedAt
                ? `Last emptied ${dateTime(s.drawerEmptiedAt)}`
                : s?.stateHistoryFrom
                  ? `None seen since ${shortDay(s.stateHistoryFrom.slice(0, 10))}`
                  : undefined
            }
            loading={summary.isPending && !summaryFailed}
          />
          <LevelMeter
            label="Litter level"
            icon={Layers}
            value={s?.litterLevel}
            polarity="low-is-bad"
            loading={summary.isPending && !summaryFailed}
          />
          <LevelMeter
            label="Waste drawer"
            icon={Container}
            value={s?.wasteDrawerLevel}
            polarity="high-is-bad"
            warnAt={50}
            criticalAt={80}
            loading={summary.isPending && !summaryFailed}
          />
          <DrawerForecastTile
            data={drawer.data}
            loading={drawer.isPending && !drawer.isError}
          />
        </section>

        <div className="lt-enter" style={{ animationDelay: "260ms" }}>
        <HealthSignalsPanel
          data={health.data}
          loading={health.isPending}
          petName={pet?.name}
          isError={health.isError || robots.isError}
          onRetry={() => (robots.isError ? robots.refetch() : health.refetch())}
        />
        </div>

        {/* Each chart owns its own range now -- the useful window differs
            per chart, so a single page-level control fit none of them well. */}
        <div className="lt-enter" style={{ animationDelay: "360ms" }}>
        <VisitsChart
          robotId={robotId}
          unavailable={robots.isError}
          onRetry={() => robots.refetch()}
        />
        </div>

        <div
          className="lt-enter grid gap-6 lg:grid-cols-2"
          style={{ animationDelay: "460ms" }}
        >
          <VisitsHourlyChart
            robotId={robotId}
            unavailable={robots.isError}
            onRetry={() => robots.refetch()}
          />
          <WeightChart
            data={weights.data}
            loading={weights.isPending}
            petName={pet?.name}
            trend={health.data?.weight}
            hasBaseline={health.data?.hasBaseline}
            isError={weights.isError || pets.isError}
            onRetry={() => (pets.isError ? pets.refetch() : weights.refetch())}
          />
        </div>

        <div className="lt-enter" style={{ animationDelay: "560ms" }}>
        <EventsTable
          data={events.data}
          loading={events.isPending}
          isError={events.isError || robots.isError}
          onRetry={() => (robots.isError ? robots.refetch() : events.refetch())}
        />
        </div>
      </div>
    </div>
  );
}

/**
 * Manual refresh, with the spinner tied to the press rather than to
 * `useIsFetching` alone. The widgets poll on their own every one to fifteen
 * minutes, and spinning the header icon each time one of those lands would put
 * a flicker on the page that nobody asked for.
 */
function useManualRefresh() {
  const queryClient = useQueryClient();
  const fetching = useIsFetching() > 0;
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    if (!fetching) setSpinning(false);
  }, [fetching]);

  return {
    spinning,
    run: () => {
      setSpinning(true);
      queryClient.invalidateQueries();
    },
  };
}
