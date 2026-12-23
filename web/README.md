# web

The litter-tracker dashboard: React 19, Vite, TypeScript, Tailwind v4,
shadcn/ui, TanStack Query, and Recharts. It only reads from the .NET API. The
one exception is the notification settings page, which writes preferences.

For the whole-stack picture (ports, user secrets, running the database and
ingester), see the [root README](../README.md#local-development).

## Running

```bash
npm install
npm run dev          # http://localhost:5173, proxies /api + /health to dotnet run on :5020
npm run dev:docker   # same, but proxies to the api container on :8080 (API_HOST_PORT)
npm run build        # tsc -b && vite build -- the type check runs here, not in dev
npm run lint         # oxlint
```

There is no test runner yet. `lib/stats.ts` and `lib/levels.ts` are kept pure
so they can be tested directly once one is added.

In development the Vite proxy keeps every request same-origin. In production
nginx does the same thing against `api:8080` (see `nginx.conf`). So CORS never
applies, and `VITE_API_BASE` stays unset.

Locally the API runs **without a password** unless you set
`Auth__PasswordHash`, so you go straight to the dashboard. To work on the login
screen, set it as described in
[Access control](../README.md#access-control).

`?theme=dark` or `?theme=light` in the URL overrides the OS colour scheme. Use
it to check both palettes.

## Layout

```
src/
  main.tsx, App.tsx    Query client, auth gate, top-level error boundary
  lib/
    api.ts             Typed fetch client + DTO types (mirrors api/Dtos.cs)
    format.ts          Date/number formatting
    stats.ts           Pure numeric helpers (median, windowed median)
    levels.ts          Pure severity logic for the level meters
    eventIcons.ts      Event code -> icon mapping
    utils.ts           shadcn's cn()
  hooks/
    useLitterData.ts   One TanStack Query hook per endpoint, with poll intervals
    useAuth.ts         Session query + sign-out
    useNotificationSettings.ts
    useMotion.ts       useChangeKey: re-trigger a CSS highlight only on change
    useThemeSync.ts    Mirrors OS dark mode onto <html class="dark">
  components/
    Dashboard.tsx      The page: tiles, charts, events, settings
    *Chart.tsx         Card wrappers: data, loading, error, toolbar
    charts/plots.tsx   The Recharts plots themselves (lazy-loaded chunk)
    charts/lazy.tsx    Lazy handles + PlotFallback skeleton
    ui/                shadcn components -- generated, edit sparingly
```

`@/` resolves to `src/`.

## How it fits together

**Auth gate.** `App.tsx` asks `/api/auth/session` on boot and shows
`LoginCard` until the session is authenticated. A 401 from *any* query is
caught in the `QueryCache` and switches the app back to the login card. If you
need to change the session state, use `queryClient.setQueryData(SESSION_KEY, …)`
and never `queryClient.clear()`. The comment in `useSignOut` explains why.

**Data fetching.** Every endpoint gets one hook in `useLitterData.ts`. Poll
intervals follow the ingester, which reconciles every 5 minutes, so polling
faster than about a minute wastes requests. Queries retry once, but never on a
401. To add an endpoint:

1. Add the DTO and the route to `api/Dtos.cs` and `api/Endpoints/`.
2. Mirror the type and add a method in `lib/api.ts`.
3. Add a hook in `useLitterData.ts` with a sensible `refetchInterval`.

**Timezones.** The API buckets data by day and hour in its configured
`DisplayTimeZone`. The frontend only *formats* timestamps and must never
re-bucket them (see the note at the top of `lib/format.ts`).

**Failure states.** These are layered:
- `WidgetError` in a card covers one request failing.
- `IngestHealthBanner` covers the API being unreachable or ingest going stale.
- `ErrorBoundary` at the root catches a render-time crash.

New cards should render `WidgetError` on `isError`. Otherwise a failed request
leaves a skeleton on screen forever.

**Charts.** Recharts is lazy-loaded. All plots live in `charts/plots.tsx` and
are imported only through the handles in `charts/lazy.tsx`, so they share one
chunk. When you add a plot, export it from `plots.tsx`, add a handle in
`lazy.tsx`, and wrap it in `PlotFallback` with a `height` that matches the
plot's own. Charts are deliberately not animated. Polling hands Recharts a new
array every minute, which would restart the animation each time.

**Nullable data.** Most DTO fields are nullable because the robot doesn't
always report them. `null` means "unknown" and must not be drawn as zero or
as OK. The same goes for `SignalSeverity` `'Unknown'`.

## UI components

shadcn/ui (style `radix-nova`, Lucide icons). Add components with:

```bash
npx shadcn@latest add <component>
```

They land in `src/components/ui/`. Theme tokens and the chart and status
colours (`--status-critical` and friends) are in `src/index.css`.
