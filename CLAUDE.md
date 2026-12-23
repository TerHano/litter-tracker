# CLAUDE.md

Litter-Robot 4 tracker: a Python ingester writes Whisker API data to Postgres,
a .NET minimal API reads it, and a React dashboard shows it. The full guide is
in [README.md](README.md), and frontend detail is in [web/README.md](web/README.md).

## Hard rules

- **The ingester owns the schema.** Schema changes are a new numbered SQL file
  in `db/migrations/`. Migrations are forward-only, so never edit one that has
  been applied. **Never add EF Core migrations.**
- **The ingester is the only writer of ingested data.** The API writes only
  `notification_settings` and `notification_config` (user preferences). Do not
  add API writes to any other table.
- **Don't hand-edit `api/Models/` or `api/Data/`.** They are scaffolded from
  the database, so regenerate them (README → Schema changes). Only the six tables
  from `001_init.sql` are scaffolded. Later tables are queried with Dapper and
  raw SQL in their endpoints.
- **DTOs in `api/Dtos.cs` are the API contract.** Keep them separate from the
  entities. When one changes, update its mirror in `web/src/lib/api.ts`.
- **Day and hour bucketing happens server-side** in `DisplayTimeZone`. The
  frontend formats timestamps and never re-buckets them.
- **`null` means unknown**, and so does severity `Unknown`. Never render either
  as zero or OK.
- Never commit `.env` or secrets. The API's local connection string is kept in
  `dotnet user-secrets`.

## Commands

```bash
docker compose up -d db ingester        # db on localhost:5433
(cd api && dotnet run)                  # :5020
(cd web && npm run dev)                 # :5173, proxies /api to :5020
(cd web && npm run build)               # type check + build
(cd web && npm run lint)                # oxlint
dotnet build api                        # API compile check
```

There is no automated test suite yet. Verify changes with the builds and lint
above.

## Where things live

- `ingester/litter_ingester/`: `main.py` (session, websocket, poll), `store.py`
  (all SQL writes), `health.py` + `notify.py` (alerts via ntfy)
- `api/Endpoints/`: one file per route group, wired up in `Program.cs`.
  `api/Auth/` holds the shared-password cookie auth.
- `web/src/`: `lib/api.ts` (typed client), `hooks/useLitterData.ts` (one query
  hook per endpoint), `components/` (cards), `components/ui/` (shadcn)

## Conventions

- Comments explain *why*, especially for deliberate deviations. Keep that
  style, and read the existing comment before changing guarded code.
- Frontend cards handle loading (a skeleton), errors (`WidgetError`), and
  nullable data. Recharts plots go through `components/charts/lazy.tsx`.
- Adding a health alert means adding a `notification_kinds` row in a migration
  and a check in `health.py`. The settings page picks it up automatically.
