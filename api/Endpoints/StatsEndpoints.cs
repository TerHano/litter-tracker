using Dapper;
using Npgsql;

namespace LitterTracker.Api.Endpoints;

/// <summary>Aggregate queries. These use Dapper rather than EF because they
/// need Postgres-side date bucketing (<c>AT TIME ZONE</c>, <c>generate_series</c>)
/// that LINQ can't express, and because bucketing in C# would mean pulling
/// every event row across the wire.</summary>
public static class StatsEndpoints
{
    /// <summary>Output cache policy applied to the aggregate endpoints, defined
    /// in <c>Program.cs</c>. Shared with <see cref="HealthSignalsEndpoints"/>,
    /// which is aggregate work of the same shape.</summary>
    internal const string AggregateCachePolicy = "aggregates";

    /// <summary>Percentage-point fall in waste drawer level that counts as an
    /// emptying. Observed sensor noise on a real unit is a few points in both
    /// directions, so this sits well clear of it.</summary>
    private const int DrawerEmptiedDropPercent = 20;

    public static RouteGroupBuilder MapStatsEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/stats/visits-daily", async (
            string? robotId,
            int? days,
            string? tz,
            NpgsqlDataSource dataSource,
            IConfiguration config,
            CancellationToken ct) =>
        {
            var timezone = ResolveTimezone(tz, config);
            if (!IsValidTimezone(timezone)) return Results.BadRequest($"Unknown timezone '{timezone}'.");
            var window = Math.Clamp(days ?? 30, 1, 730);

            // LEFT JOIN against a generated date series so days with no visits
            // come back as zero instead of being missing -- a chart needs the gap.
            //
            // The series starts no earlier than the first event ever recorded.
            // Before ingest began there is no evidence either way, and emitting
            // zeros there would read as "the cat didn't go" -- inventing a
            // behaviour change that is really just the start of collection.
            const string sql = """
                WITH bounds AS (
                    SELECT
                        (now() AT TIME ZONE @tz)::date AS today,
                        (SELECT min(occurred_at AT TIME ZONE @tz)::date
                           FROM robot_events
                          WHERE @robotId::text IS NULL OR robot_id = @robotId) AS first_day
                ),
                days AS (
                    SELECT generate_series(
                        greatest(today - (@window - 1), coalesce(first_day, today)),
                        today,
                        interval '1 day'
                    )::date AS day
                    FROM bounds
                )
                SELECT d.day AS Day, count(e.id)::int AS Visits
                FROM days d
                LEFT JOIN robot_events e
                       ON (e.occurred_at AT TIME ZONE @tz)::date = d.day
                      AND e.action_code = @code
                      AND (@robotId::text IS NULL OR e.robot_id = @robotId)
                GROUP BY d.day
                ORDER BY d.day
                """;

            await using var conn = await dataSource.OpenConnectionAsync(ct);
            // Dapper materializes a Postgres `date` as DateTime, so map through
            // a row type rather than binding the DateOnly DTO directly.
            var rows = await conn.QueryAsync<DailyVisitsRow>(new CommandDefinition(sql,
                new { tz = timezone, window, robotId, code = EventEndpoints.CatDetectedCode },
                cancellationToken: ct));
            return Results.Ok(rows.Select(r =>
                new DailyVisitsDto(DateOnly.FromDateTime(r.Day), r.Visits)));
        })
            .WithName("GetDailyVisits")
            .WithSummary("Cat visits per day, zero-filled, in the given timezone.")
            .CacheOutput(AggregateCachePolicy);

        group.MapGet("/stats/visits-weekly", async (
            string? robotId,
            int? weeks,
            string? tz,
            NpgsqlDataSource dataSource,
            IConfiguration config,
            CancellationToken ct) =>
        {
            var timezone = ResolveTimezone(tz, config);
            if (!IsValidTimezone(timezone)) return Results.BadRequest($"Unknown timezone '{timezone}'.");
            var window = Math.Clamp(weeks ?? 12, 1, 260);

            // Weeks start Sunday (US convention): date - dow gives the Sunday
            // on or before that date.
            //
            // days_covered is the overlap between the week and the period we
            // actually have data for. A week clipped at either end -- the
            // current one, or the first week of collection -- carries a lower
            // total for reasons that have nothing to do with the cat, so the
            // count is reported alongside the flag rather than hidden.
            const string sql = """
                WITH bounds AS (
                    SELECT
                        (now() AT TIME ZONE @tz)::date AS today,
                        (SELECT min(occurred_at AT TIME ZONE @tz)::date
                           FROM robot_events
                          WHERE @robotId::text IS NULL OR robot_id = @robotId) AS first_day
                ),
                anchors AS (
                    SELECT
                        today,
                        first_day,
                        today - extract(dow FROM today)::int AS this_week,
                        first_day - extract(dow FROM first_day)::int AS first_week
                    FROM bounds
                ),
                weeks AS (
                    SELECT generate_series(
                        greatest(this_week - (@window - 1) * 7,
                                 coalesce(first_week, this_week)),
                        this_week,
                        interval '7 days'
                    )::date AS week_start
                    FROM anchors
                )
                SELECT
                    w.week_start AS WeekStart,
                    count(e.id)::int AS Visits,
                    (least(a.today, w.week_start + 6)
                     - greatest(coalesce(a.first_day, w.week_start), w.week_start) + 1)::int
                        AS DaysCovered
                FROM weeks w
                CROSS JOIN anchors a
                LEFT JOIN robot_events e
                       ON (e.occurred_at AT TIME ZONE @tz)::date >= w.week_start
                      AND (e.occurred_at AT TIME ZONE @tz)::date <  w.week_start + 7
                      AND e.action_code = @code
                      AND (@robotId::text IS NULL OR e.robot_id = @robotId)
                GROUP BY w.week_start, a.today, a.first_day
                ORDER BY w.week_start
                """;

            await using var conn = await dataSource.OpenConnectionAsync(ct);
            var rows = await conn.QueryAsync<WeeklyRow>(new CommandDefinition(sql,
                new { tz = timezone, window, robotId, code = EventEndpoints.CatDetectedCode },
                cancellationToken: ct));

            return Results.Ok(rows.Select(r => new WeeklyVisitsDto(
                DateOnly.FromDateTime(r.WeekStart),
                r.Visits,
                r.DaysCovered,
                r.DaysCovered < 7)));
        })
            .WithName("GetWeeklyVisits")
            .WithSummary("Total visits per calendar week (Sunday start), flagging partial weeks.")
            .CacheOutput(AggregateCachePolicy);

        group.MapGet("/stats/summary", async (
            string? robotId,
            string? tz,
            NpgsqlDataSource dataSource,
            IConfiguration config,
            CancellationToken ct) =>
        {
            var timezone = ResolveTimezone(tz, config);
            if (!IsValidTimezone(timezone)) return Results.BadRequest($"Unknown timezone '{timezone}'.");

            const string sql = """
                WITH target AS (
                    SELECT id FROM robots
                    WHERE @robotId::text IS NULL OR id = @robotId
                    ORDER BY last_seen_at DESC LIMIT 1
                ),
                latest_state AS (
                    SELECT s.*, r.name AS robot_name
                    FROM robot_states s
                    JOIN robots r ON r.id = s.robot_id
                    WHERE s.robot_id = (SELECT id FROM target)
                    ORDER BY s.observed_at DESC, s.id DESC
                    LIMIT 1
                ),
                visits AS (
                    SELECT (occurred_at AT TIME ZONE @tz)::date AS day, count(*)::int AS n
                    FROM robot_events
                    WHERE action_code = @code
                      AND robot_id = (SELECT id FROM target)
                      AND occurred_at >= now() - interval '8 days'
                    GROUP BY 1
                ),
                latest_weight AS (
                    SELECT weight, recorded_at FROM pet_weight_readings
                    ORDER BY recorded_at DESC LIMIT 1
                ),
                -- Emptying the drawer is not reported as an event, so infer it
                -- from the level collapsing. The threshold is deliberately far
                -- above observed sensor noise (a few points either way, and it
                -- drifts upward as well as down) so ordinary jitter can never
                -- register as an emptying.
                levels AS (
                    SELECT observed_at, waste_drawer_level,
                           lag(waste_drawer_level) OVER (ORDER BY observed_at, id) AS prev
                    FROM robot_states
                    WHERE robot_id = (SELECT id FROM target)
                      AND waste_drawer_level IS NOT NULL
                ),
                emptied AS (
                    SELECT observed_at FROM levels
                    WHERE prev IS NOT NULL AND prev - waste_drawer_level >= @emptyDrop
                    ORDER BY observed_at DESC LIMIT 1
                )
                SELECT
                    (SELECT robot_name FROM latest_state)          AS RobotName,
                    (SELECT status_text FROM latest_state)         AS StatusText,
                    (SELECT is_online FROM latest_state)           AS IsOnline,
                    (SELECT observed_at FROM latest_state)         AS ObservedAt,
                    (SELECT litter_level FROM latest_state)        AS LitterLevel,
                    (SELECT waste_drawer_level FROM latest_state)  AS WasteDrawerLevel,
                    (SELECT cycles_after_drawer_full FROM latest_state) AS CyclesAfterDrawerFull,
                    coalesce((SELECT n FROM visits
                              WHERE day = (now() AT TIME ZONE @tz)::date), 0) AS VisitsToday,
                    coalesce((SELECT n FROM visits
                              WHERE day = (now() AT TIME ZONE @tz)::date - 1), 0) AS VisitsYesterday,
                    (SELECT round(avg(n)::numeric, 1)::double precision FROM visits
                     WHERE day < (now() AT TIME ZONE @tz)::date) AS SevenDayAverageVisits,
                    (SELECT weight FROM latest_weight)      AS LatestWeight,
                    (SELECT recorded_at FROM latest_weight) AS LatestWeightAt,
                    (SELECT observed_at FROM emptied)       AS DrawerEmptiedAt,
                    (SELECT min(observed_at) FROM robot_states
                      WHERE robot_id = (SELECT id FROM target)) AS StateHistoryFrom
                """;

            await using var conn = await dataSource.OpenConnectionAsync(ct);
            var row = await conn.QuerySingleOrDefaultAsync<SummaryDto>(new CommandDefinition(sql,
                new
                {
                    tz = timezone,
                    robotId,
                    code = EventEndpoints.CatDetectedCode,
                    emptyDrop = DrawerEmptiedDropPercent,
                },
                cancellationToken: ct));
            return row is null ? Results.NotFound() : Results.Ok(row);
        })
            .WithName("GetSummary")
            .WithSummary("Dashboard header: current state, visits today vs baseline, latest weight.")
            .CacheOutput(AggregateCachePolicy);

        group.MapGet("/stats/visits-hourly", async (
            string? robotId,
            int? days,
            string? tz,
            NpgsqlDataSource dataSource,
            IConfiguration config,
            CancellationToken ct) =>
        {
            var timezone = ResolveTimezone(tz, config);
            if (!IsValidTimezone(timezone)) return Results.BadRequest($"Unknown timezone '{timezone}'.");
            var window = Math.Clamp(days ?? 30, 1, 730);

            const string sql = """
                WITH hours AS (SELECT generate_series(0, 23) AS hour)
                SELECT h.hour AS Hour, count(e.id)::int AS Visits
                FROM hours h
                LEFT JOIN robot_events e
                       ON extract(hour FROM (e.occurred_at AT TIME ZONE @tz)) = h.hour
                      AND e.action_code = @code
                      AND e.occurred_at >= now() - make_interval(days => @window)
                      AND (@robotId::text IS NULL OR e.robot_id = @robotId)
                GROUP BY h.hour
                ORDER BY h.hour
                """;

            await using var conn = await dataSource.OpenConnectionAsync(ct);
            var rows = await conn.QueryAsync<HourlyVisits>(new CommandDefinition(sql,
                new { tz = timezone, window, robotId, code = EventEndpoints.CatDetectedCode },
                cancellationToken: ct));
            return Results.Ok(rows);
        })
            .WithName("GetHourlyVisits")
            .WithSummary("Visit distribution by hour of day -- reveals the cat's routine.")
            .CacheOutput(AggregateCachePolicy);

        return group;
    }

    private record HourlyVisits(int Hour, int Visits);

    private record DailyVisitsRow(DateTime Day, int Visits);

    private record WeeklyRow(DateTime WeekStart, int Visits, int DaysCovered);

    internal static string ResolveTimezone(string? tz, IConfiguration config) =>
        string.IsNullOrWhiteSpace(tz)
            ? config["DisplayTimeZone"] ?? "UTC"
            : tz;

    /// <summary>Guards against a bad tz reaching Postgres as a runtime error.
    /// The value is always passed as a parameter, so this is not an injection
    /// defense -- it's for a clean 400 instead of a 500.</summary>
    internal static bool IsValidTimezone(string tz)
    {
        try
        {
            TimeZoneInfo.FindSystemTimeZoneById(tz);
            return true;
        }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            return false;
        }
    }
}
