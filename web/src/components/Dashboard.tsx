import { useEffect, useState } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import {
  Cat,
  Container,
  Footprints,
  Layers,
  LogOut,
  Recycle,
  RefreshCw,
  Settings,
} from "lucide-react";
import { BaselineProgress } from "@/components/BaselineProgress";
import { EventsTable } from "@/components/EventsTable";
import { HealthSignalsPanel } from "@/components/HealthSignalsPanel";
import { IngestHealthBanner } from "@/components/IngestHealthBanner";
import { LevelMeter } from "@/components/LevelMeter";
import { NotificationSettings } from "@/components/NotificationSettings";
import { RobotHero } from "@/components/RobotHero";
import { StatTile } from "@/components/StatTile";
import { VisitsChart } from "@/components/VisitsChart";
import { VisitsHourlyChart } from "@/components/VisitsHourlyChart";
import { WeightChart } from "@/components/WeightChart";
import { WidgetError } from "@/components/WidgetError";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSession, useSignOut } from "@/hooks/useAuth";
import {
  useCurrentState,
  useDrawerForecast,
  useHealthSignals,
  usePets,
  useRobots,
  useSummary,
  useWeights,
} from "@/hooks/useLitterData";
import { relativeAge } from "@/lib/format";

export function Dashboard() {
  // Synced with the URL hash rather than bringing in a router: the app is one
  // screen plus settings, and syncing with history lets browser Back and
  // mobile edge-swipe return to the dashboard instead of leaving the PWA.
  const [showSettings, setShowSettings] = useState(
    () => window.location.hash === "#settings",
  );

  useEffect(() => {
    const sync = () => setShowSettings(window.location.hash === "#settings");
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  const openSettings = () => {
    if (window.location.hash !== "#settings") {
      window.history.pushState({ view: "settings" }, "", "#settings");
    }
    setShowSettings(true);
  };

  const closeSettings = () => {
    const state = window.history.state as { view?: string } | null;
    if (state?.view === "settings") {
      window.history.back();
      return;
    }
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
    setShowSettings(false);
  };

  const session = useSession();
  const signOut = useSignOut();
  const refresh = useManualRefresh();
  const robots = useRobots();
  const pets = usePets();
  const [selectedRobotId, setSelectedRobotId] = useState<string | undefined>();
  const [selectedPetId, setSelectedPetId] = useState<string | undefined>();

  const robot =
    robots.data?.find((r) => r.id === selectedRobotId) ?? robots.data?.[0];
  const robotId = robot?.id;
  const pet = pets.data?.find((p) => p.id === selectedPetId) ?? pets.data?.[0];

  const hasMultipleRobots = (robots.data?.length ?? 0) > 1;
  const hasMultiplePets = (pets.data?.length ?? 0) > 1;

  const summary = useSummary(robotId);
  const currentState = useCurrentState(robotId);
  const drawerForecast = useDrawerForecast(robotId);
  const weights = useWeights(pet?.id);
  const health = useHealthSignals(robotId);

  const summaryFailed = summary.isError || robots.isError;
  const s = summary.data;

  const visitsHint = s
    ? s.sevenDayAverageVisits !== null
      ? `Avg ${s.sevenDayAverageVisits.toFixed(1)}/day`
      : `${s.visitsYesterday} yesterday`
    : undefined;

  const cyclesHint = s
    ? `${s.cyclesLastSevenDays.toLocaleString()} in last 7 days`
    : undefined;

  const forecast = drawerForecast.data;
  const drawerHint =
    s?.cyclesAfterDrawerFull != null && s.cyclesAfterDrawerFull > 0 ? (
      `${s.cyclesAfterDrawerFull} ${s.cyclesAfterDrawerFull === 1 ? "cycle" : "cycles"} past full`
    ) : forecast?.daysUntilFull !== null &&
      forecast?.daysUntilFull !== undefined ? (
      <span title={forecast.note}>
        {forecast.daysUntilFull < 1
          ? "Full in <1 day"
          : `Full in ~${Math.round(forecast.daysUntilFull)}d`}
      </span>
    ) : s?.drawerEmptiedAt ? (
      `Emptied ${relativeAge(Math.max(0, (Date.now() - Date.parse(s.drawerEmptiedAt)) / 1000))}`
    ) : undefined;

  if (showSettings) {
    return <NotificationSettings onBack={closeSettings} />;
  }

  return (
    <div className="lt-safe bg-background min-h-svh">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <Cat className="size-6" aria-hidden />
              {pet?.name ? `${pet.name}'s Litter Box` : "Litter tracker"}
            </h1>

            {hasMultipleRobots && robot && (
              <Select value={robot.id} onValueChange={setSelectedRobotId}>
                <SelectTrigger size="sm" className="w-[160px]" aria-label="Select robot">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {robots.data!.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name ?? r.model ?? r.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {hasMultiplePets && pet && (
              <Select value={pet.id} onValueChange={setSelectedPetId}>
                <SelectTrigger size="sm" className="w-[140px]" aria-label="Select pet">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pets.data!.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name ?? p.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="flex items-center gap-1">
            {/* Installed to the home screen there is no browser reload, so
                without this a stale number has no recourse at all. Omitting
                data-icon="inline-start" keeps horizontal padding symmetric so
                icon-only buttons stay centered below sm. */}
            <Button
              variant="ghost"
              className="min-w-11 sm:min-w-0"
              onClick={refresh.run}
              aria-label="Refresh"
            >
              <RefreshCw
                className={refresh.spinning ? "animate-spin" : undefined}
                aria-hidden
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>

            <Button
              variant="ghost"
              className="min-w-11 sm:min-w-0"
              onClick={openSettings}
              aria-label="Settings"
            >
              <Settings aria-hidden />
              <span className="hidden sm:inline">Settings</span>
            </Button>

            {/* Hidden below sm to prevent accidental icon-only sign-outs on
                phones; Settings always provides an explicit Sign out button. */}
            {session.data?.authRequired && (
              <Button
                variant="ghost"
                className="hidden sm:inline-flex"
                onClick={() => signOut.mutate()}
                disabled={signOut.isPending}
                aria-label="Sign out"
              >
                <LogOut aria-hidden />
                <span>Sign out</span>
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

        <div className="lt-enter" style={{ animationDelay: "110ms" }}>
          <RobotHero
            robot={robot}
            state={currentState.data}
            summary={s}
            loading={!summaryFailed && summary.isPending && currentState.isPending}
            isError={robots.isError || (summary.isError && currentState.isError)}
          />
        </div>

        {/* Two-up on phones, four across on wide screens. Each tile is a number
            and a caption, so a full-width tile was mostly empty space. */}
        <section
          className="lt-enter"
          style={{ animationDelay: "160ms" }}
          aria-label="Current status"
        >
          {summaryFailed ? (
            <Card>
              <CardContent>
                <WidgetError
                  what="current status"
                  onRetry={() =>
                    robots.isError ? robots.refetch() : summary.refetch()
                  }
                  height="h-[120px]"
                />
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <StatTile
                label="Visits today"
                icon={Footprints}
                value={s?.visitsToday ?? "--"}
                hint={visitsHint}
                loading={summary.isPending}
              />
              <StatTile
                label="Clean cycles"
                icon={Recycle}
                value={s?.cycleCount?.toLocaleString() ?? "--"}
                hint={cyclesHint}
                loading={summary.isPending}
              />
              <LevelMeter
                label="Litter level"
                icon={Layers}
                value={s?.litterLevel}
                polarity="low-is-bad"
                loading={summary.isPending}
              />
              <LevelMeter
                label="Waste drawer"
                icon={Container}
                value={s?.wasteDrawerLevel}
                polarity="high-is-bad"
                warnAt={50}
                criticalAt={80}
                hint={drawerHint}
                loading={summary.isPending}
              />
            </div>
          )}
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
            robotId={robotId}
            unavailable={robots.isError}
            onRetry={() => robots.refetch()}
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
