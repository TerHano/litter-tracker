/** Typed client for the .NET API. Mirrors api/Dtos.cs. */

export interface Robot {
  id: string
  serial: string | null
  name: string | null
  model: string | null
  setupDate: string | null
  timezone: string | null
  lastSeenAt: string
}

export interface RobotState {
  observedAt: string
  statusCode: string | null
  statusText: string | null
  isOnline: boolean | null
  isSleeping: boolean | null
  litterLevel: number | null
  litterLevelCalculated: number | null
  litterLevelState: string | null
  wasteDrawerLevel: number | null
  isWasteDrawerFull: boolean | null
  cycleCount: number | null
  cyclesAfterDrawerFull: number | null
  cycleCapacity: number | null
  scoopsSavedCount: number | null
  petWeight: number | null
  powerStatus: string | null
  firmware: string | null
}

export interface RobotEvent {
  occurredAt: string
  actionCode: string
  actionText: string | null
  /** Measurement split out of the action string; null for value-less events. */
  actionValue: number | null
  actionUnit: string | null
}

export interface Pet {
  id: string
  name: string | null
  petType: string | null
  breed: string | null
  gender: string | null
  birthday: string | null
  weight: number | null
  lastWeightReading: number | null
}

export interface WeightReading {
  recordedAt: string
  weight: number
}

export interface DailyVisits {
  day: string
  visits: number
}

export interface WeeklyVisits {
  weekStart: string
  visits: number
  daysCovered: number
  /** Fewer than 7 days of coverage -- the current week, or the first week of
   *  collection. Its total is lower for reasons unrelated to the cat. */
  isPartial: boolean
}

export interface HourlyVisits {
  hour: number
  visits: number
}

export interface Summary {
  robotName: string | null
  statusText: string | null
  isOnline: boolean | null
  observedAt: string | null
  litterLevel: number | null
  wasteDrawerLevel: number | null
  cyclesAfterDrawerFull: number | null
  visitsToday: number
  visitsYesterday: number
  sevenDayAverageVisits: number | null
  latestWeight: number | null
  latestWeightAt: string | null
  /** Inferred from a sharp drop in drawer level; null when never observed. */
  drawerEmptiedAt: string | null
  /** Oldest state snapshot, i.e. how far back the inference can see. */
  stateHistoryFrom: string | null
  /** Lifetime cycles from the unit's own odometer -- includes cycles run
   *  before this project started collecting. */
  cycleCount: number | null
  /** Tracks cycleCount on current firmware; only worth showing when they
   *  disagree. */
  scoopsSavedCount: number | null
  cyclesLastSevenDays: number
  setupDate: string | null
}

/** Where a fill rate was measured. `PriorCycles` is a weaker claim than
 *  `CurrentCycle` and must not be presented as equivalent. */
export type FillRateBasis = 'None' | 'CurrentCycle' | 'PriorCycles'

export interface DrawerForecast {
  currentLevel: number | null
  observedAt: string | null
  /** Null when no emptying has been observed yet. */
  lastEmptiedAt: string | null
  percentPerDay: number | null
  basis: FillRateBasis
  samplePoints: number
  spanHours: number | null
  fullAt: string | null
  daysUntilFull: number | null
  /** One sentence on where the rate came from, or why there isn't one. */
  note: string
}

/** Mirrors SignalSeverity in the API. `Unknown` means "not enough history to
 *  judge" and must never be rendered as if it were `Ok`. */
export type SignalSeverity = 'Unknown' | 'Ok' | 'Warning' | 'Critical'

export interface HealthSignal {
  id: string
  title: string
  severity: SignalSeverity
  detail: string
  awaitingBaseline: boolean
  observedAt: string | null
}

export interface WeightTrend {
  recentMedian: number | null
  baselineMedian: number | null
  percentChange: number | null
  warnBelow: number | null
  criticalBelow: number | null
  recentReadings: number
  baselineReadings: number
}

export interface VisitFrequency {
  recentMeanPerDay: number | null
  baselineMeanPerDay: number | null
  percentChange: number | null
  recentDays: number
  baselineDays: number
}

export interface HealthSignals {
  daysOfHistory: number
  baselineRequiredDays: number
  hasBaseline: boolean
  baselineReadyOn: string | null
  weight: WeightTrend
  frequency: VisitFrequency
  signals: HealthSignal[]
}

export interface IngestHealth {
  lastSuccessfulSyncAt: string | null
  secondsSinceLastSuccess: number | null
  failuresLastHour: number
  lastError: string | null
  isStale: boolean
}

/** Mirrors the severity column on notification_kinds. Lowercase because it
 *  comes from the database catalog, not from the C# enum. */
export type NotificationSeverity = 'info' | 'warning' | 'critical'

export interface NotificationKind {
  kind: string
  label: string
  description: string
  severity: NotificationSeverity
  enabled: boolean
  defaultEnabled: boolean
}

export interface NotificationConfig {
  enabled: boolean
  quietHoursStart: number | null
  quietHoursEnd: number | null
  digestHour: number
}

export interface NotificationSettings {
  config: NotificationConfig
  kinds: NotificationKind[]
  /** False when the ingester has no ntfy topic configured, which makes every
   *  toggle on this page inert until .env is filled in. */
  deliveryConfigured: boolean
}

export interface NotificationAlert {
  id: number
  kind: string
  severity: NotificationSeverity
  title: string
  body: string
  raisedAt: string
  notifiedAt: string | null
  clearedAt: string | null
  notifyError: string | null
}

/** Session state from /api/auth/session. `authRequired` is false only when the
 *  API runs with no password configured, which it refuses to do in production. */
export interface Session {
  authRequired: boolean
  authenticated: boolean
}

/** Base URL. Empty in dev so Vite's proxy handles it on the same origin. */
const BASE = import.meta.env.VITE_API_BASE ?? ''

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  // Explicit rather than relying on fetch's default: every request here has to
  // carry the session cookie, and that is worth stating.
  const res = await fetch(`${BASE}${path}`, { signal, credentials: 'same-origin' })
  if (!res.ok) {
    throw new ApiError(res.status, `${path} returned ${res.status}`)
  }
  return (await res.json()) as T
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    throw new ApiError(res.status, `${path} returned ${res.status}`)
  }
  return (await res.json()) as T
}

/** The settings page is the only writer in the app; everything else reads. */
async function put(path: string, body: unknown): Promise<void> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    throw new ApiError(res.status, `${path} returned ${res.status}`)
  }
}

export class ApiError extends Error {
  // Declared as a field rather than a constructor parameter property, which
  // `erasableSyntaxOnly` disallows.
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const qs = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') search.set(k, String(v))
  }
  const s = search.toString()
  return s ? `?${s}` : ''
}

export const api = {
  session: (signal?: AbortSignal) => get<Session>('/api/auth/session', signal),

  /** Throws ApiError 401 for a wrong password and 429 once the API's login
   *  rate limit trips -- both are expected outcomes the login form renders. */
  login: (password: string) => post<Session>('/api/auth/login', { password }),

  logout: () => post<Session>('/api/auth/logout'),

  robots: (signal?: AbortSignal) => get<Robot[]>('/api/robots', signal),

  currentState: (robotId: string, signal?: AbortSignal) =>
    get<RobotState>(`/api/robots/${robotId}/current`, signal),

  events: (
    robotId: string,
    opts: { action?: string; limit?: number } = {},
    signal?: AbortSignal,
  ) => get<RobotEvent[]>(`/api/robots/${robotId}/events${qs(opts)}`, signal),

  pets: (signal?: AbortSignal) => get<Pet[]>('/api/pets', signal),

  weights: (petId: string, opts: { limit?: number } = {}, signal?: AbortSignal) =>
    get<WeightReading[]>(`/api/pets/${petId}/weights${qs(opts)}`, signal),

  summary: (opts: { robotId?: string; tz?: string } = {}, signal?: AbortSignal) =>
    get<Summary>(`/api/stats/summary${qs(opts)}`, signal),

  visitsDaily: (
    opts: { robotId?: string; days?: number; tz?: string } = {},
    signal?: AbortSignal,
  ) => get<DailyVisits[]>(`/api/stats/visits-daily${qs(opts)}`, signal),

  visitsWeekly: (
    opts: { robotId?: string; weeks?: number; tz?: string } = {},
    signal?: AbortSignal,
  ) => get<WeeklyVisits[]>(`/api/stats/visits-weekly${qs(opts)}`, signal),

  healthSignals: (
    opts: { robotId?: string; tz?: string } = {},
    signal?: AbortSignal,
  ) => get<HealthSignals>(`/api/health-signals${qs(opts)}`, signal),

  drawerForecast: (opts: { robotId?: string } = {}, signal?: AbortSignal) =>
    get<DrawerForecast>(`/api/stats/drawer-forecast${qs(opts)}`, signal),

  visitsHourly: (
    opts: { robotId?: string; days?: number; tz?: string } = {},
    signal?: AbortSignal,
  ) => get<HourlyVisits[]>(`/api/stats/visits-hourly${qs(opts)}`, signal),

  notificationSettings: (signal?: AbortSignal) =>
    get<NotificationSettings>('/api/notifications/settings', signal),

  updateNotificationSettings: (body: {
    config?: NotificationConfig
    kinds?: Record<string, boolean>
  }) => put('/api/notifications/settings', body),

  notificationAlerts: (opts: { limit?: number } = {}, signal?: AbortSignal) =>
    get<NotificationAlert[]>(`/api/notifications/alerts${qs(opts)}`, signal),

  /** Returns 503 with a body when ingest is stale, which is a real answer
   *  rather than an error -- so this one reads the body either way. */
  ingestHealth: async (signal?: AbortSignal): Promise<IngestHealth> => {
    const res = await fetch(`${BASE}/health/ingest`, {
      signal,
      credentials: 'same-origin',
    })
    if (res.status !== 200 && res.status !== 503) {
      throw new ApiError(res.status, `/health/ingest returned ${res.status}`)
    }
    return (await res.json()) as IngestHealth
  },
}
