import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

/** The ingester reconciles every 5 minutes, so anything faster than about a
 *  minute is wasted requests against unchanged data. */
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

// Refetched on the summary's cadence rather than the charts': it sits in the
// same tile row and a slower interval would leave the two disagreeing.
export const useDrawerForecast = (robotId?: string) =>
  useQuery({
    queryKey: ['drawer-forecast', robotId],
    queryFn: ({ signal }) => api.drawerForecast({ robotId }, signal),
    refetchInterval: MINUTE,
    enabled: robotId !== undefined,
  })

export const useVisitsDaily = (robotId: string | undefined, days: number) =>
  useQuery({
    queryKey: ['visits-daily', robotId, days],
    queryFn: ({ signal }) => api.visitsDaily({ robotId, days }, signal),
    refetchInterval: 5 * MINUTE,
    enabled: robotId !== undefined,
  })

export const useVisitsWeekly = (robotId: string | undefined, weeks: number) =>
  useQuery({
    queryKey: ['visits-weekly', robotId, weeks],
    queryFn: ({ signal }) => api.visitsWeekly({ robotId, weeks }, signal),
    refetchInterval: 5 * MINUTE,
    enabled: robotId !== undefined,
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
    queryFn: ({ signal }) => api.weights(petId!, { limit: 365 }, signal),
    refetchInterval: 15 * MINUTE,
    enabled: Boolean(petId),
  })

export const useEvents = (robotId: string | undefined, limit = 25) =>
  useQuery({
    queryKey: ['events', robotId, limit],
    queryFn: ({ signal }) => api.events(robotId!, { limit }, signal),
    refetchInterval: MINUTE,
    enabled: Boolean(robotId),
  })

export const useHealthSignals = (robotId?: string) =>
  useQuery({
    queryKey: ['health-signals', robotId],
    queryFn: ({ signal }) => api.healthSignals({ robotId }, signal),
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
