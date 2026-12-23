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
| `health_alerts` | Health anomalies that have fired, with delivery status. Rows are cleared, never deleted, so a recurrence is distinguishable from a continuation. |
| `notification_kinds` / `notification_settings` / `notification_config` | The alert catalog and the toggles behind the settings page. See [Health notifications](#health-notifications). |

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

## Deploying

Pushing to `master` builds three images, publishes them to GHCR, and deploys —
see [Continuous deployment](#continuous-deployment). The manual path below is
the one-time server setup, and the fallback when you want to deploy by hand.

Point an A record at the server first — Caddy issues the certificate on the
first request for the name and needs it to already resolve.

```bash
# on the server, as a non-root user with docker installed
sudo mkdir -p /srv/litter-tracker && sudo chown $USER /srv/litter-tracker
cd /srv/litter-tracker
curl -O https://raw.githubusercontent.com/TerHano/litter-tracker/master/.env.example
mv .env.example .env && $EDITOR .env       # set AUTH_PASSWORD_HASH
```

`.env` is the one part of the stack CI never touches — it stays on the box and
is never in the repo. Both compose files are copied in by the deploy job, so
there is no `git clone` on the server and no source to keep in sync.

To deploy by hand, or for the very first run:

```bash
cd /srv/litter-tracker
docker compose -f docker-compose.yml -f docker-compose.prod.yml pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
docker compose logs -f ingester
```

`-f docker-compose.prod.yml` is what swaps the locally-built images for the
published ones. Forget it and compose tries to build from source that is not
on the server.

### TLS

Handled by the **Caddy container** that fronts the box, which lives in its own
compose stack and owns ports 80 and 443. This stack does not publish a web port
at all: `docker-compose.prod.yml` joins the `web` container to Caddy's network
and Caddy reaches it directly.

Create the shared network once, if the Caddy stack has not already:

```bash
docker network create caddy_net
```

Then add a site block to Caddy's config:

```caddyfile
litter.example.com {
	encode zstd gzip
	reverse_proxy litter-web:80
	header Strict-Transport-Security "max-age=31536000; includeSubDomains"
}
```

`litter-web` is a network alias set in `docker-compose.prod.yml`, not a
container name — it stays stable across redeploys and replica renames, which a
generated container name does not. Port 80 is the port *inside* the container,
so nothing is exposed to the host.

Reload Caddy (`docker exec <caddy> caddy reload --config /etc/caddy/Caddyfile`,
or restart its container) and the site is live. Both stacks must be on
`caddy_net` for the name to resolve.

Only the database publishes a host port, on `127.0.0.1:5433`, for `psql` over
an SSH tunnel. Nothing else in this stack is reachable from the host at all —
Caddy is the sole public listener. Open only 22, 80, and 443 in the firewall.

Notes for that environment:

- Postgres is published on `127.0.0.1:5432` only. Do not change that to
  `0.0.0.0` — put the .NET API in the same compose project and let it reach
  `db:5432` over the compose network instead. To connect from your laptop, use
  an SSH tunnel: `ssh -L 5432:127.0.0.1:5432 you@droplet`.
- `restart: unless-stopped` covers droplet reboots.
- Back up the volume: `docker compose exec db pg_dump -U litter litter | gzip > backup.sql.gz`.
  Worth a cron job to DO Spaces once there's history you'd miss.
- Whisker credentials live only in `.env` (gitignored). If you'd rather not put
  your primary account password on a server, create a second Whisker account
  and share the robot to it from the app.
- Certificates belong to the Caddy stack's own volume, not to this one, so
  redeploying here never touches them.

## Continuous deployment

`.github/workflows/docker-image.yml` builds `api`, `web`, and `ingester` in
parallel, pushes them to GHCR, then copies the compose files to the server and
runs `pull` + `up -d`. A pull request builds all three as a check and publishes
nothing.

**Architecture.** Images are built `linux/arm64` only, matching the Oracle
Ampere shape they deploy to. The x86 runner emits it under QEMU, which is why
`docker/setup-qemu-action` is in the job. `platforms:` and the server's
architecture have to agree — when they do not, the pull fails with
`no matching manifest for linux/<arch>`, which is the loud, obvious failure you
want. Build both (`linux/amd64,linux/arm64`) if the target may change again.

**Repo secrets** (Settings → Secrets and variables → Actions). These are the
same four the werewolf deploy uses, so if both live on the same box they are
already set:

| Secret | Value |
| --- | --- |
| `ORACLE_HOST` | Server hostname or IP. |
| `ORACLE_USERNAME` | SSH user — the one owning `/srv/litter-tracker`. |
| `ORACLE_KEY` | Private key, full PEM including the header and footer lines. |
| `ORACLE_PORT` | SSH port. |

`GITHUB_TOKEN` is provided automatically and is what pushes to GHCR; no PAT is
needed for the build.

**Pulling from GHCR on the server.** The packages are private, as they should
be — the repo is private and these images are its compiled output. The deploy
job logs the server in with `GITHUB_TOKEN`, which carries `packages: read` for
the length of the job and then expires, so no personal access token has to live
on the box and there is no expiry date to be surprised by later.

That login is scoped to `/srv/litter-tracker/.docker` via `DOCKER_CONFIG`
rather than the user's `~/.docker/config.json`. A neighbouring stack may hold
its own `ghcr.io` credentials there, and a shared config would mean each deploy
overwrites the other's.

To pull by hand on the server, authenticate the same way for one command:

```bash
export DOCKER_CONFIG=/srv/litter-tracker/.docker
echo <a PAT with read:packages> | docker login ghcr.io -u TerHano --password-stdin
docker compose -f docker-compose.yml -f docker-compose.prod.yml pull
```

**Sharing a box with another stack.** The compose project name is pinned to
`litter-tracker`, so containers, networks, and volumes never collide with a
neighbouring stack. Ports are the only real constraint:

- The API's `8080` is **not published in production** — `docker-compose.prod.yml`
  resets it. nginx reaches the API over the compose network, so the host port
  only ever mattered for debugging a local stack. It is reset because the
  werewolf stack publishes its web service on 8080, and two containers cannot
  hold the same host port.
- The frontend publishes no host port in production — Caddy reaches it over
  `caddy_net` — so there is nothing left to collide.
- Nothing here wants 80 or 443. The Caddy stack keeps them.

Note that `docker image prune -f` in the deploy job talks to the whole daemon,
not just this project. It only removes dangling images, and a running
container's image is never dangling, so a neighbouring stack is safe — but its
*previous* image layers will be collected too, so a rollback there means a
re-pull.

## Health notifications

Optional. Set `NTFY_TOPIC` in `.env` and the ingester starts evaluating a set
of cat-health signals and pushing anything abnormal to
[ntfy](https://ntfy.sh); leave it blank and none of it runs. Toggle individual
alerts from the dashboard's settings page.

**What it deliberately does not send.** Drawer full, litter low, faults, robot
offline. The Whisker app already pushes all of those, and a second copy of a
notification you already get is how people learn to swipe alerts away without
reading them. The only device-level alert here is *tracking has stopped*,
because Whisker cannot tell you that this project has broken.

| Alert | Fires when | Tier |
| --- | --- | --- |
| Repeated visits | 3 trips inside 60 minutes | urgent |
| No visits | Nothing for 18 hours, robot online | urgent |
| Long visits | 2+ trips today past the cat's own median + 3×MAD | urgent |
| Visiting more / less | 2 of the last 3 complete days outside the band | heads-up |
| Weight trending down | 7-day median >5% below the 30-day median | heads-up |
| Rapid weight loss | Past 10%, or >8% inside two weeks | urgent |
| Tracking has stopped | No successful sync in an hour | heads-up |
| Daily summary | Once a day at the configured hour | off by default |

**Why it is built this way.** A health alert you do not trust is worse than no
alert, so the whole design is about not crying wolf:

- **Baselines, not thresholds.** Every signal compares the cat against its own
  28-day history. "Six visits" means nothing without knowing that this cat
  usually makes three.
- **Median and MAD, not mean and standard deviation.** One 14-visit day
  inflates a standard deviation enough to hide the next real event for a week.
  The median absolute deviation does not move.
- **The baseline excludes the days being judged**, ending four days back. A
  slow three-day deterioration would otherwise raise the very baseline it is
  measured against and never fire.
- **Persistence, not spikes.** Frequency signals need 2 of the last 3 complete
  days outside the band. Today is never judged: a half-finished day always
  looks like a collapse in visit frequency.
- **A floor under the band.** A cat whose MAD is 0.5 would otherwise alert at
  4 visits against a median of 3, so a deviation must also clear an absolute
  minimum.
- **Silence until there is history.** Below `HEALTH_MIN_HISTORY_DAYS` (14) the
  baselined signals do not fire at all. A fresh install would otherwise alert
  on everything for a fortnight. Visit clustering is the exception -- it
  compares visits to each other, so it works on day one.
- **Nothing about the cat is evaluated when the pipeline is stale.** Every
  signal here is an absence-of-evidence test, so all of them read as healthy
  when the data stops arriving. A stale ingester produces exactly one alert,
  about the ingester.
- **Notify on transition, then go quiet.** An ongoing condition holds one open
  row in `health_alerts`; urgent ones repeat every `HEALTH_COOLDOWN_HOURS`,
  heads-up ones speak once per episode. When the condition clears the row is
  closed, so a recurrence is a new alert rather than a continuation.

**Two dedupe windows, on purpose.** One physical trip can raise several `CD`
events, so `health_visits` collapses anything inside 15 minutes and every
count reads that view. The cluster check reads `health_visits_fine`, which
collapses only 2 minutes, because the pattern it exists to find -- repeated
short trips -- is exactly what the coarse window erases. It over-counts by
design; nothing else reads it.

**Single-cat assumption.** `CD` events carry no pet identity, so every visit
signal is a household aggregate. With a second cat they silently become
meaningless rather than obviously broken. Only the weight signals are per-pet.

**Quiet hours** hold the heads-up tier until morning and let the urgent tier
through, because those are the ones worth waking up for. A held alert is not
lost: it has an open row with no `notified_at`, and goes out on the first
evaluation after the window ends. A failed ntfy call works the same way --
recorded on the row and retried, so an ntfy outage delays an alert rather than
dropping it.

**Where it lives.** The metrics are SQL views in migration 005, which state no
verdicts; the thresholds are all in `ingester/litter_ingester/health.py` and
tunable from `.env`. The evaluator runs on its own task, independent of the
Whisker session -- which is what lets it report that the session has died.

These are prompts to go and look at the cat, not diagnoses, and the message
copy is written that way.

### The settings page

The dashboard's gear icon opens per-alert toggles, quiet hours, a master
switch, and the alert history with delivery status.

This is the one place the .NET API writes, which is a deliberate exception to
the "Python owns every write" rule at the top of this file. That rule exists so
two services never race over ingested data; `notification_settings` and
`notification_config` are not ingested data but user preferences the ingester
only ever reads. The write is confined to those two tables, the catalog and
every ingested table stay read-only there, and the schema is still owned by the
ingester's migrations.

The catalog of alerts lives in `notification_kinds` rather than in code,
because the ingester, the API, and the settings page all need the same list and
three hand-maintained copies would drift. Adding an alert means a migration row
and a check in `health.py`; the settings page picks it up with no change.

## Access control

One shared password guards the whole dashboard. There are no accounts: this
tracks one household's cat, and a user table would be ceremony around a single
secret.

Set it before the first deploy:

```bash
dotnet run --project api -- hash-password
# prompts, then prints: AUTH_PASSWORD_HASH=pbkdf2-sha256$210000$...
```

Paste that line into `.env` and restart. The plaintext is never written
anywhere — the droplet only ever holds a PBKDF2-SHA256 hash, so a leaked `.env`
does not hand over the password.

How it works:

- `POST /api/auth/login` checks the password and issues an HttpOnly,
  `SameSite=Strict`, Secure session cookie signed by ASP.NET data protection.
  It is rate-limited to 10 attempts per 5 minutes per IP.
- Every `/api/*` route requires that cookie, as does `/health/ingest` — sync
  timestamps and raw upstream errors are real information. Only `/health`
  stays open, so an external uptime monitor still has something to watch.
- Sessions last 30 days and slide, so an open tab is never logged out mid-use.
  The signing keys live on the `apikeys` volume; without it every rebuild would
  sign you out.
- The React app asks `/api/auth/session` on boot and renders the login card
  until it says yes. A 401 on any later poll flips it straight back, so an
  expired session shows a login card rather than six broken widgets.
- The SPA bundle itself is served to anyone, as it must be — it contains no
  data, only the login form.

`docker compose` does not enforce this — it interpolates the whole file on
every invocation, so making `AUTH_PASSWORD_HASH` a required variable would also
block `docker compose up db ingester`, which needs no password. The check lives
in `AuthOptions` instead: forget it and the api container exits with that
message in `docker compose logs api`.

**Development runs without a password.** `AuthOptions` refuses to start in
Production without `Auth__PasswordHash`, but leaves auth off when it is unset
so `dotnet run` needs no setup. To exercise the login screen locally, set
`Auth__PasswordHash` in `api/appsettings.Development.json` or user secrets.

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
exception you'll notice. `GET /health/ingest` exposes this, and the dashboard's
banner reads it. The underlying query is roughly:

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

ASP.NET Core 10 minimal API on `http://localhost:8080`. Read-only apart from
the two notification-preference tables — see
[The settings page](#the-settings-page).

Everything under `/api` needs the session cookie, so the table below assumes
you have one — see [Access control](#access-control).

| Endpoint | Returns |
| --- | --- |
| `GET /health` | Liveness only. **Anonymous**, so an uptime monitor can watch it. |
| `GET /health/ingest` | Whether the ingester is still writing. **503 when stale** (no successful sync in 15 min). Requires the session cookie. |
| `GET /api/auth/session` | Whether a password is required and whether you have entered it. Anonymous. |
| `POST /api/auth/login` | `{"password":"..."}` → session cookie. 401 if wrong, 429 after 10 tries in 5 minutes. |
| `POST /api/auth/logout` | Clears the cookie. |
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
| `GET /api/health-signals?tz&robotId` | Derived health signals for the dashboard panel. |
| `GET /api/notifications/settings` | Alert catalog with the user's toggles, quiet hours, and whether ntfy is configured at all. |
| `PUT /api/notifications/settings` | `{"config":{...},"kinds":{"weight-loss":false}}`. Partial: omit either half. 400 on an unknown kind or an hour outside 0–23. |
| `GET /api/notifications/alerts?limit` | Alerts that have fired, newest first, with delivery status. |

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

Other ways to run it:

- **VS Code:** the `Dev: API + Web` launch config starts `db` + `ingester` in
  Docker and the Vite dev server, then runs the API under the debugger.
- **`docker compose watch`:** rebuilds a service's image whenever its source
  changes. Every image is a built artifact, so this is a full rebuild per
  change. Use it to check the production builds, not for day-to-day UI work.
- **`npm run dev:docker`** (in `web/`): Vite against the `api` *container*
  (`:8080`) instead of `dotnet run` (`:5020`).

### Schema changes

The model is scaffolded from the live database (5433 is the host port the
`db` container publishes):

```bash
dotnet ef dbcontext scaffold "Host=localhost;Port=5433;Database=litter;Username=litter;Password=..." \
  Npgsql.EntityFrameworkCore.PostgreSQL -o Models --context LitterDbContext \
  --context-dir Data --no-onconfiguring \
  --table robots --table robot_states --table robot_events \
  --table pets --table pet_weight_readings --table sync_runs --force
```

Do **not** add EF migrations. The Python ingester owns the schema via
`db/migrations/*.sql`; two migration systems on one database will fight. To
change the schema: add the next numbered file in `db/migrations/` (forward-only,
never edit an applied one), restart the ingester, and re-scaffold if you
changed a scaffolded table.

Only the six tables from `001_init.sql` are scaffolded. Tables added later
(`health_alerts`, `notification_*`) are read with Dapper and raw SQL in their
endpoints. Keep the `--table` list as it is unless you mean to move a table
into the EF model.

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
    health.py          Health signal evaluation, alert bookkeeping
    notify.py          ntfy publishing
    main.py            Session supervisor, websocket handler, poll loop
  Dockerfile           Build context is the repo root (needs db/)
api/
  Models/, Data/       Scaffolded from the database -- regenerate, don't edit
  Dtos.cs              Response contracts (mirrored by web/src/lib/api.ts)
  Auth/                Shared-password login, session cookie, hash-password command
  Endpoints/           Robot, Event, Pet, Stats, Health, HealthSignals, Notification
  Program.cs           DI, CORS, endpoint wiring
web/                   React + Vite dashboard -- see web/README.md
  nginx.conf           Production server: static files + /api proxy
.github/workflows/     Build images, push to GHCR, deploy
docker-compose.yml     Local / base stack
docker-compose.prod.yml  Production overrides (GHCR images, joins the Caddy network)
```

## The frontend

The dashboard in `web/` is documented in [web/README.md](web/README.md):
structure, data fetching, auth gating, and conventions.
