# litter-tracker

Ingests Litter-Robot 4 data from the Whisker API into Postgres, so a .NET API
and React frontend can read it later.

```
Whisker API ──► ingester (Python) ──► Postgres ◄── API (.NET) ◄── web (React)
                 websocket + poll        │
                                   schema owned here
```

The Python service is the **only writer**. Everything downstream is read-only.
That boundary is the whole point of the split: `pylitterbot` is the only
maintained client for Whisker's unofficial API (it handles Cognito auth, the
LR4 GraphQL endpoints, and the AppSync websocket), and it's Python. Isolating
it means the rest of the stack stays .NET.

## What gets stored

| Table | Contents |
| --- | --- |
| `robots` | One row per unit: serial, name, model, setup date, timezone. |
| `robot_states` | Append-only state snapshots — status, litter level, waste drawer level, cycle counts, pet weight, faults, firmware. A row is written **only when something changes**, so the websocket's chatty heartbeats don't bloat the table. Full raw payload kept in `raw jsonb`. |
| `robot_events` | Discrete activity events with their `LitterBoxStatus` code — `CD` (cat detected), `CCP` (clean cycle), `CCC` (cycle complete), `DFS` (drawer full), plus faults. This is what you'll chart. |
| `pets` | Your cat's profile from Whisker. |
| `pet_weight_readings` | Weight measurements over time. |
| `sync_runs` | Ingest health: when each reconcile ran, what it wrote, any error. |

Every table keeps the raw JSON where it's non-trivial, so if you later want a
field that isn't modeled you can backfill from history instead of having lost it.

## Running locally

```bash
cp .env.example .env      # fill in WHISKER_USERNAME, WHISKER_PASSWORD, POSTGRES_PASSWORD
docker compose up --build
```

That starts all three services. For just the ingester and its database:

```bash
docker compose up -d --build db ingester
docker compose logs -f ingester
```

The ingester waits for the database healthcheck, applies migrations, then
connects to Whisker. First run backfills whatever activity history Whisker
still has (last ~100 events by default). A healthy start looks like:

```
applying migration 001_init.sql
connected: Litter-Robot 4 (LR4C1234)
reconcile ok: 100 events, 1 states, 50 weights
```

Bad credentials look like this, and are retried every 15 minutes rather than
every minute — repeated failed Cognito attempts can get the Whisker account
rate-limited:

```
Whisker login rejected: Unable to login to Litter-Robot: Incorrect username or
password. Check WHISKER_USERNAME and WHISKER_PASSWORD, then restart.
```

**Host ports.** Postgres publishes on `127.0.0.1:5433` and the API on `:8080`,
both configurable via `POSTGRES_HOST_PORT` / `API_HOST_PORT`. 5433 is the
default because 5432 is very often already taken by a local Postgres or another
container. Containers always reach each other on `db:5432` over the compose
network, so changing the host port affects only `psql` and SSH tunnels.

Without Docker:

```bash
cd ingester
python -m venv .venv && ./.venv/bin/pip install -e .
DATABASE_URL=postgres://... WHISKER_USERNAME=... WHISKER_PASSWORD=... \
  ./.venv/bin/litter-ingester
```

## Deploying to a DigitalOcean droplet

A $6/mo basic droplet is plenty — this is one idle websocket and a small
Postgres.

```bash
# on the droplet, as a non-root user with docker installed
git clone <your-repo> litter-tracker && cd litter-tracker
cp .env.example .env && $EDITOR .env
docker compose up -d --build
docker compose logs -f ingester
```

Notes for that environment:

- Postgres is published on `127.0.0.1:5432` only. Do not change that to
  `0.0.0.0` — put the .NET API in the same compose project and let it reach
  `db:5432` over the compose network instead. To connect from your laptop, use
  an SSH tunnel: `ssh -L 5432:127.0.0.1:5432 you@droplet`.
- `restart: unless-stopped` covers droplet reboots.
- Back up the volume: `docker compose exec db pg_dump -U litter litter | gzip > backup.sql.gz`.
  Worth a cron job to DO Spaces once there's history you'd miss.
- Whisker credentials live only in `.env` (gitignored). If you'd rather not put
  your primary account password on a droplet, create a second Whisker account
  and share the robot to it from the app.

## Reliability model

Two independent paths, both idempotent, so overlap is harmless:

1. **Websocket subscription** — fires on state change. Updates are queued and
   written by a separate task, so a slow database can't stall the socket.
2. **Reconcile poll** (every `POLL_INTERVAL_SECONDS`, default 300) — re-reads
   activity and weight history and re-inserts with `ON CONFLICT DO NOTHING`.
   This is what recovers data missed during a disconnect.

If the session dies (token expiry, Whisker API change), the supervisor logs it,
records a failed `sync_runs` row, and rebuilds the whole session after 60s.

**Watch `sync_runs`.** The failure mode of an unofficial API is silence, not an
exception you'll notice. Have the .NET API expose something like:

```sql
SELECT max(finished_at) FILTER (WHERE error IS NULL) AS last_good,
       count(*) FILTER (WHERE error IS NOT NULL
                        AND started_at > now() - interval '1 hour') AS recent_failures
FROM sync_runs;
```

If `last_good` is more than ~15 minutes old, ingest is broken. Upgrading
`pylitterbot` is the usual fix.

## Queries the frontend will probably want

Visits per day:

```sql
SELECT date_trunc('day', occurred_at AT TIME ZONE 'America/New_York') AS day,
       count(*) AS visits
FROM robot_events
WHERE action_code = 'CD'
GROUP BY 1 ORDER BY 1 DESC;
```

Weight trend:

```sql
SELECT recorded_at, weight FROM pet_weight_readings ORDER BY recorded_at;
```

Waste drawer fill since last emptying:

```sql
SELECT observed_at, waste_drawer_level, cycles_after_drawer_full
FROM robot_states ORDER BY observed_at DESC LIMIT 500;
```

## The API

ASP.NET Core 9 minimal API, read-only, on `http://localhost:8080`.

| Endpoint | Returns |
| --- | --- |
| `GET /health` | Liveness only. |
| `GET /health/ingest` | Whether the ingester is still writing. **503 when stale** (no successful sync in 15 min), so an uptime monitor can watch the URL directly. |
| `GET /api/robots` | All units. |
| `GET /api/robots/{id}/current` | Latest state snapshot. |
| `GET /api/robots/{id}/states?from&to&limit` | State history. |
| `GET /api/robots/{id}/events?from&to&action&limit` | Activity events. `action` takes a comma-separated list, case-insensitive: `?action=CD` for visits, `?action=dfs,pd` for faults. |
| `GET /api/actions` | Known `LitterBoxStatus` codes and their meanings. |
| `GET /api/pets` | Pet profiles. |
| `GET /api/pets/{id}/weights?from&to&limit` | Weight series, oldest first, chart-ready. |
| `GET /api/stats/summary?tz` | Dashboard header: current state, visits today vs yesterday vs 7-day average, latest weight. |
| `GET /api/stats/visits-daily?days&tz&robotId` | Visits per day, **zero-filled** so chart gaps are real zeros. |
| `GET /api/stats/visits-hourly?days&tz&robotId` | Visit distribution by hour of day. |

Timezone matters and is a real parameter, not decoration — bucketing UTC
timestamps by NY days versus Auckland days produces genuinely different counts.
Default comes from `DisplayTimeZone`; override per request with `?tz=`. An
unknown zone returns 400, not 500.

`limit` clamps at 5000, `days` at 730.

OpenAPI is served at `/openapi/v1.json` in Development.

## Local development

The API and frontend run **on the host** for hot reload; only the database and
ingester stay in Docker.

| Piece | Where | Port |
| --- | --- | --- |
| web | host, `npm run dev` | 5173 |
| api | host, `dotnet run` | 5020 |
| db | Docker | 5433 (published) |
| ingester | Docker | — |

```bash
docker compose up -d db ingester    # leave api/web stopped
(cd api && dotnet run)              # 5020, from launchSettings.json
(cd web && npm run dev)             # 5173
```

Open http://localhost:5173. Vite proxies `/api` and `/health` to `:5020`, so
requests stay same-origin and CORS never applies locally.

The API reads its connection string from **user secrets**, so no password is
committed. Set it once per machine:

```bash
cd api
dotnet user-secrets set "ConnectionStrings:Litter" \
  "Host=localhost;Port=5433;Database=litter;Username=litter;Password=<from .env>"
```

**Don't run the `api` or `web` compose services at the same time.** They serve
the same database on 8080/3000, and having two stacks up makes it ambiguous
which one you're looking at.

To go back to the fully containerized stack: `docker compose up -d` .

### Schema changes

The model is scaffolded from the live database:

```bash
dotnet ef dbcontext scaffold "Host=localhost;Port=5432;Database=litter;Username=litter;Password=..." \
  Npgsql.EntityFrameworkCore.PostgreSQL -o Models --context LitterDbContext \
  --context-dir Data --no-onconfiguring \
  --table robots --table robot_states --table robot_events \
  --table pets --table pet_weight_readings --table sync_runs --force
```

Do **not** add EF migrations. The Python ingester owns the schema via
`db/migrations/*.sql`; two migration systems on one database will fight. To
change the schema: add `002_*.sql`, restart the ingester, re-scaffold.

DTOs in `api/Dtos.cs` are deliberately separate from the scaffolded entities, so
regenerating the model doesn't silently change the public API contract.

## Layout

```
db/migrations/         Plain SQL, forward-only, applied by the ingester
ingester/
  litter_ingester/
    config.py          Environment configuration
    migrate.py         Migration runner
    store.py           All SQL writes
    main.py            Session supervisor, websocket handler, poll loop
  Dockerfile           Build context is the repo root (needs db/)
api/
  Models/, Data/       Scaffolded from the database -- regenerate, don't edit
  Dtos.cs              Response contracts
  Endpoints/           Robot, Event, Pet, Stats, Health
  Program.cs           DI, CORS, endpoint wiring
docker-compose.yml
```

## Next: the frontend

`docker compose up` gives you `db`, `ingester`, and `api`. A Vite React app on
`http://localhost:5173` is already allowed by CORS (change with
`FRONTEND_ORIGIN`). The three charts worth building first are visits-daily with
a 7-day rolling mean, the weight series, and the hour-of-day histogram.
