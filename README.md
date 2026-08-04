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

The ingester applies migrations on startup, then connects. First run backfills
whatever activity history Whisker still has (last ~100 events by default).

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

## Wiring up the .NET API

Scaffold read-only entities from the live database rather than hand-writing them:

```bash
dotnet ef dbcontext scaffold "Host=db;Database=litter;Username=litter;Password=..." \
  Npgsql.EntityFrameworkCore.PostgreSQL -o Models --no-onconfiguring
```

Do **not** add EF migrations. The Python ingester owns the schema via
`db/migrations/*.sql`; two migration systems on one database will fight. When
you change the schema, add `002_*.sql` and re-scaffold.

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
docker-compose.yml
```
