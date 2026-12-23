import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

/** The ingester reconciles every 5 minutes, so anything faster than about a
 *  minute is wasted requests against unchanged data. */
const DAY = 24 * 60 * 60 * 1000
const MINUTE = 60_000

export const useRobots = () =>
  useQuery({
    queryKey: ['robots'],
    queryFn: ({ signal }) => api.robots(signal),
    staleTime: 30 * MINUTE,
  })

export const usePets = () =>
  useQuery({
    queryKey: ['pets'],
    queryFn: ({ signal }) => api.pets(signal),
    staleTime: 30 * MINUTE,
  })

export const useSummary = (robotId?: string) =>
  useQuery({
    queryKey: ['summary', robotId],
    queryFn: ({ signal }) => api.summary({ robotId }, signal),
    refetchInterval: MINUTE,
    enabled: robotId !== undefined,
  })

export const useCurrentState = (robotId?: string) =>
  useQuery({
    queryKey: ['current-state', robotId],
    queryFn: ({ signal }) => api.currentState(robotId!, signal),
    refetchInterval: MINUTE,
    enabled: Boolean(robotId),
  })

export const useVisitsDaily = (
  robotId: string | undefined,
  days: number,
  enabled = true,
) =>
  useQuery({
    queryKey: ['visits-daily', robotId, days],
    queryFn: ({ signal }) => api.visitsDaily({ robotId, days }, signal),
    refetchInterval: 5 * MINUTE,
    enabled: enabled && robotId !== undefined,
  })

export const useVisitsWeekly = (
  robotId: string | undefined,
  weeks: number,
  enabled = true,
) =>
  useQuery({
    queryKey: ['visits-weekly', robotId, weeks],
    queryFn: ({ signal }) => api.visitsWeekly({ robotId, weeks }, signal),
    refetchInterval: 5 * MINUTE,
    enabled: enabled && robotId !== undefined,
  })

export const useVisitsHourly = (robotId: string | undefined, days: number) =>
  useQuery({
    queryKey: ['visits-hourly', robotId, days],
    queryFn: ({ signal }) => api.visitsHourly({ robotId, days }, signal),
    refetchInterval: 5 * MINUTE,
    enabled: robotId !== undefined,
  })

export const useWeights = (petId: string | undefined) =>
  useQuery({
    queryKey: ['weights', petId],
    // The last 30 days: the chart plots the final 7 and the headline median
    // spans all 30. Bounded by date rather than by count -- the endpoint
    // returns oldest-first, so a count limit would eventually serve the
    // oldest readings and drop the newest. Computed per fetch so the window
    // moves with each refetch without churning the query key.
    queryFn: ({ signal }) =>
      api.weights(
        petId!,
        { from: new Date(Date.now() - 30 * DAY).toISOString(), limit: 5000 },
        signal,
      ),
    refetchInterval: 15 * MINUTE,
    enabled: Boolean(petId),
  })

export const useEvents = (
  robotId: string | undefined,
  opts: { limit?: number; action?: string } = {},
) => {
  const { limit = 25, action } = opts
  return useQuery({
    queryKey: ['events', robotId, limit, action ?? null],
    queryFn: ({ signal }) => api.events(robotId!, { limit, action }, signal),
    refetchInterval: MINUTE,
    enabled: Boolean(robotId),
    placeholderData: keepPreviousData,
  })
}

export const useHealthSignals = (robotId?: string) =>
  useQuery({
    queryKey: ['health-signals', robotId],
    queryFn: ({ signal }) => api.healthSignals({ robotId }, signal),
    refetchInterval: 5 * MINUTE,
    enabled: robotId !== undefined,
  })

export const useDrawerForecast = (robotId?: string) =>
  useQuery({
    queryKey: ['drawer-forecast', robotId],
    queryFn: ({ signal }) => api.drawerForecast({ robotId }, signal),
    refetchInterval: 5 * MINUTE,
    enabled: robotId !== undefined,
  })

export const useIngestHealth = () =>
  useQuery({
    queryKey: ['ingest-health'],
    queryFn: ({ signal }) => api.ingestHealth(signal),
    refetchInterval: MINUTE,
    // A stale ingester is the thing this page most needs to surface, so keep
    // polling even when the tab is in the background.
    refetchIntervalInBackground: true,
  })
