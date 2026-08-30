using Dapper;
using Npgsql;

namespace LitterTracker.Api.Endpoints;

/// <summary>
/// Derived health signals. All the interpretation lives here so the frontend
/// renders conclusions rather than re-deriving them, and so the thresholds sit
/// in one auditable place.
///
/// These are prompts to look closer, not diagnoses.
/// </summary>
public static class HealthSignalsEndpoints
{
    // --- Thresholds -------------------------------------------------------

    /// <summary>Visits inside <see cref="ClusterWindowMinutes"/> that indicate
    /// repeated unproductive trips. In a male cat this is the presentation of
    /// urethral obstruction, which is fatal within 24-48h untreated -- the one
    /// signal here that is genuinely time-critical.</summary>
    private const int ClusterVisitCount = 3;
    private const int ClusterWindowMinutes = 60;

    /// <summary>How far back to look for a cluster. Long enough to catch an
    /// overnight episode, short enough that a resolved one stops shouting.</summary>
    private const int ClusterLookbackHours = 48;

    /// <summary>Percent weight loss vs baseline. 5% is clinically significant
    /// in a cat; 10% warrants investigation.</summary>
    private const double WeightWarnDropPercent = 5.0;
    private const double WeightCriticalDropPercent = 10.0;

    /// <summary>Sustained deviation in visit frequency, either direction.
    /// Up suggests polyuria; down suggests constipation or obstruction.</summary>
    private const double FrequencyWarnPercent = 50.0;

    /// <summary>Days of history before any baseline comparison is trustworthy.
    /// Below this every baselined signal reports Unknown rather than Ok.</summary>
    private const int BaselineRequiredDays = 28;

    private const int RecentWindowDays = 7;

    public static RouteGroupBuilder MapHealthSignalsEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/health-signals", async (
            string? robotId,
            string? tz,
            NpgsqlDataSource dataSource,
            IConfiguration config,
            CancellationToken ct) =>
        {
            var timezone = StatsEndpoints.ResolveTimezone(tz, config);
            if (!StatsEndpoints.IsValidTimezone(timezone))
                return Results.BadRequest($"Unknown timezone '{timezone}'.");

            await using var conn = await dataSource.OpenConnectionAsync(ct);

            var history = await conn.QuerySingleAsync<HistoryRow>(new CommandDefinition(
                """
                SELECT
                    COALESCE((
                        SELECT ((now() AT TIME ZONE @tz)::date
                              - min(occurred_at AT TIME ZONE @tz)::date) + 1
                        FROM robot_events
                        WHERE @robotId::text IS NULL OR robot_id = @robotId
                    ), 0) AS DaysOfHistory,
                    (SELECT min(occurred_at AT TIME ZONE @tz)::date
                     FROM robot_events
                     WHERE @robotId::text IS NULL OR robot_id = @robotId) AS FirstDay
                """,
                new { tz = timezone, robotId }, cancellationToken: ct));

            var hasBaseline = history.DaysOfHistory >= BaselineRequiredDays;
            DateOnly? readyOn = history.FirstDay is null
                ? null
                : DateOnly.FromDateTime(history.FirstDay.Value.AddDays(BaselineRequiredDays - 1));

            var weight = await LoadWeightTrend(conn, ct);
            var frequency = await LoadFrequency(conn, timezone, robotId, ct);
            var cluster = await LoadCluster(conn, robotId, ct);

            var signals = new List<HealthSignalDto>
            {
                BuildClusterSignal(cluster),
                BuildWeightSignal(weight, hasBaseline),
                BuildFrequencySignal(frequency, hasBaseline),
            };

            // Most severe first, so the panel leads with what matters.
            signals.Sort((a, b) => Rank(b.Severity).CompareTo(Rank(a.Severity)));

            return Results.Ok(new HealthSignalsDto(
                history.DaysOfHistory,
                BaselineRequiredDays,
                hasBaseline,
                readyOn,
                weight,
                frequency,
                signals));
        })
            .WithName("GetHealthSignals")
            .WithSummary("Derived health signals: visit clustering, weight trend, frequency drift.")
            .CacheOutput(StatsEndpoints.AggregateCachePolicy);

        return group;
    }

    private static int Rank(SignalSeverity s) => s switch
    {
        SignalSeverity.Critical => 3,
        SignalSeverity.Warning => 2,
        SignalSeverity.Unknown => 1,
        _ => 0,
    };

    // --- Queries ----------------------------------------------------------

    private sealed record HistoryRow(int DaysOfHistory, DateTime? FirstDay);

    private sealed record ClusterRow(DateTime WindowEnd, DateTime WindowStart, int Visits);

    private static async Task<ClusterRow?> LoadCluster(
        NpgsqlConnection conn, string? robotId, CancellationToken ct)
    {
        // A cluster exists when the Nth-previous visit is still inside the
        // window. Comparing against lag(n-1) is exact -- no bucketing, so an
        // episode straddling an hour boundary is still caught.
        const string sql = """
            WITH cd AS (
                SELECT occurred_at,
                       lag(occurred_at, @back) OVER (ORDER BY occurred_at) AS window_start
                FROM robot_events
                WHERE action_code = @code
                  AND occurred_at >= now() - make_interval(hours => @lookback)
                  AND (@robotId::text IS NULL OR robot_id = @robotId)
            )
            SELECT occurred_at AS WindowEnd, window_start AS WindowStart, @count AS Visits
            FROM cd
            WHERE window_start IS NOT NULL
              AND occurred_at - window_start <= make_interval(mins => @window)
            ORDER BY occurred_at DESC
            LIMIT 1
            """;

        return await conn.QuerySingleOrDefaultAsync<ClusterRow>(new CommandDefinition(sql,
            new
            {
                code = EventEndpoints.CatDetectedCode,
                back = ClusterVisitCount - 1,
                count = ClusterVisitCount,
                window = ClusterWindowMinutes,
                lookback = ClusterLookbackHours,
                robotId,
            },
            cancellationToken: ct));
    }

    private static async Task<WeightTrendDto> LoadWeightTrend(
        NpgsqlConnection conn, CancellationToken ct)
    {
        // Median rather than mean throughout: partial-entry readings produce
        // outliers that a mean would fold in.
        const string sql = """
            WITH recent AS (
                SELECT weight FROM pet_weight_readings
                WHERE recorded_at >= now() - make_interval(days => @recentDays)
            ),
            baseline AS (
                SELECT weight FROM pet_weight_readings
                WHERE recorded_at <  now() - make_interval(days => @recentDays)
                  AND recorded_at >= now() - make_interval(days => @recentDays + @baselineDays)
            )
            SELECT
                (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY weight) FROM recent)   AS RecentMedian,
                (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY weight) FROM baseline) AS BaselineMedian,
                (SELECT count(*)::int FROM recent)   AS RecentReadings,
                (SELECT count(*)::int FROM baseline) AS BaselineReadings
            """;

        var row = await conn.QuerySingleAsync<WeightRow>(new CommandDefinition(sql,
            new { recentDays = RecentWindowDays, baselineDays = BaselineRequiredDays },
            cancellationToken: ct));

        double? pct = row.RecentMedian is > 0 && row.BaselineMedian is > 0
            ? (row.RecentMedian.Value - row.BaselineMedian.Value) / row.BaselineMedian.Value * 100.0
            : null;

        // Bands are drawn from the baseline when there is one, otherwise from
        // the current median so the chart still has a reference to show.
        var anchor = row.BaselineMedian ?? row.RecentMedian;

        return new WeightTrendDto(
            Round(row.RecentMedian),
            Round(row.BaselineMedian),
            pct is null ? null : Math.Round(pct.Value, 1),
            Round(anchor * (1 - WeightWarnDropPercent / 100.0)),
            Round(anchor * (1 - WeightCriticalDropPercent / 100.0)),
            row.RecentReadings,
            row.BaselineReadings);
    }

    private sealed record WeightRow(
        double? RecentMedian, double? BaselineMedian, int RecentReadings, int BaselineReadings);

    private static async Task<VisitFrequencyDto> LoadFrequency(
        NpgsqlConnection conn, string tz, string? robotId, CancellationToken ct)
    {
        // Per-day means over two non-overlapping windows, so the recent period
        // never contaminates the baseline it is compared against.
        const string sql = """
            WITH days AS (
                SELECT (occurred_at AT TIME ZONE @tz)::date AS day, count(*)::int AS visits
                FROM robot_events
                WHERE action_code = @code
                  AND (@robotId::text IS NULL OR robot_id = @robotId)
                GROUP BY 1
            ),
            bounds AS (SELECT (now() AT TIME ZONE @tz)::date AS today)
            SELECT
                (SELECT avg(visits)::double precision FROM days, bounds
                  WHERE day > today - @recentDays) AS RecentMeanPerDay,
                (SELECT avg(visits)::double precision FROM days, bounds
                  WHERE day <= today - @recentDays
                    AND day >  today - @recentDays - @baselineDays) AS BaselineMeanPerDay,
                (SELECT count(*)::int FROM days, bounds
                  WHERE day > today - @recentDays) AS RecentDays,
                (SELECT count(*)::int FROM days, bounds
                  WHERE day <= today - @recentDays
                    AND day >  today - @recentDays - @baselineDays) AS BaselineDays
            """;

        var row = await conn.QuerySingleAsync<FreqRow>(new CommandDefinition(sql,
            new
            {
                tz,
                robotId,
                code = EventEndpoints.CatDetectedCode,
                recentDays = RecentWindowDays,
                baselineDays = BaselineRequiredDays,
            },
            cancellationToken: ct));

        double? pct = row.RecentMeanPerDay is not null && row.BaselineMeanPerDay is > 0
            ? (row.RecentMeanPerDay.Value - row.BaselineMeanPerDay.Value)
              / row.BaselineMeanPerDay.Value * 100.0
            : null;

        return new VisitFrequencyDto(
            Round(row.RecentMeanPerDay),
            Round(row.BaselineMeanPerDay),
            pct is null ? null : Math.Round(pct.Value, 1),
            row.RecentDays,
            row.BaselineDays);
    }

    private sealed record FreqRow(
        double? RecentMeanPerDay, double? BaselineMeanPerDay, int RecentDays, int BaselineDays);

    // --- Signal construction ---------------------------------------------

    private static HealthSignalDto BuildClusterSignal(ClusterRow? cluster)
    {
        // Deliberately needs no baseline: it compares visits to each other
        // within an hour, so it works from day one.
        if (cluster is null)
        {
            return new HealthSignalDto(
                "visit-cluster",
                "Repeated visits",
                SignalSeverity.Ok,
                $"No cluster of {ClusterVisitCount}+ visits within {ClusterWindowMinutes} minutes "
                + $"in the last {ClusterLookbackHours} hours.",
                false,
                null);
        }

        var span = cluster.WindowEnd - cluster.WindowStart;
        return new HealthSignalDto(
            "visit-cluster",
            "Repeated visits detected",
            SignalSeverity.Critical,
            $"{ClusterVisitCount} visits within {span.TotalMinutes:F0} minutes. In a male cat, "
            + "repeated unproductive trips to the box can indicate urinary obstruction, which is "
            + "an emergency. Check on him, and contact a vet if he is straining or producing little.",
            false,
            cluster.WindowEnd);
    }

    private static HealthSignalDto BuildWeightSignal(WeightTrendDto w, bool hasBaseline)
    {
        if (!hasBaseline || w.PercentChange is null || w.BaselineReadings == 0)
        {
            return new HealthSignalDto(
                "weight-trend",
                "Weight trend",
                SignalSeverity.Unknown,
                w.RecentMedian is null
                    ? "No weight readings yet."
                    : $"Current 7-day median {w.RecentMedian:F2} lb. Needs {BaselineRequiredDays} days "
                      + "of history before a trend can be judged.",
                true,
                null);
        }

        var change = w.PercentChange.Value;
        var direction = change >= 0 ? "up" : "down";
        var detail =
            $"7-day median {w.RecentMedian:F2} lb, {Math.Abs(change):F1}% {direction} from a baseline "
            + $"of {w.BaselineMedian:F2} lb.";

        if (change <= -WeightCriticalDropPercent)
            return new HealthSignalDto("weight-trend", "Significant weight loss",
                SignalSeverity.Critical,
                detail + " A drop of this size warrants veterinary investigation.", false, null);

        if (change <= -WeightWarnDropPercent)
            return new HealthSignalDto("weight-trend", "Weight declining",
                SignalSeverity.Warning,
                detail + " A 5% loss is clinically significant in a cat and worth raising with a vet.",
                false, null);

        if (change >= WeightCriticalDropPercent)
            return new HealthSignalDto("weight-trend", "Weight climbing",
                SignalSeverity.Warning,
                detail + " Sustained gain raises diabetes risk.", false, null);

        return new HealthSignalDto("weight-trend", "Weight stable",
            SignalSeverity.Ok, detail, false, null);
    }

    private static HealthSignalDto BuildFrequencySignal(VisitFrequencyDto f, bool hasBaseline)
    {
        if (!hasBaseline || f.PercentChange is null || f.BaselineDays == 0)
        {
            return new HealthSignalDto(
                "visit-frequency",
                "Visit frequency",
                SignalSeverity.Unknown,
                f.RecentMeanPerDay is null
                    ? "No visits recorded yet."
                    : $"Averaging {f.RecentMeanPerDay:F1} visits/day over {f.RecentDays} days. "
                      + $"Needs {BaselineRequiredDays} days of history to compare against.",
                true,
                null);
        }

        var change = f.PercentChange.Value;
        var detail =
            $"{f.RecentMeanPerDay:F1} visits/day over the last {RecentWindowDays} days, against a "
            + $"baseline of {f.BaselineMeanPerDay:F1}.";

        if (change >= FrequencyWarnPercent)
            return new HealthSignalDto("visit-frequency", "Visiting more often",
                SignalSeverity.Warning,
                detail + " A sustained increase can indicate increased urine production -- diabetes, "
                + "kidney disease, hyperthyroidism, or a urinary infection.", false, null);

        if (change <= -FrequencyWarnPercent)
            return new HealthSignalDto("visit-frequency", "Visiting less often",
                SignalSeverity.Warning,
                detail + " A sustained decrease can indicate constipation or early obstruction.",
                false, null);

        return new HealthSignalDto("visit-frequency", "Frequency normal",
            SignalSeverity.Ok, detail, false, null);
    }

    private static double? Round(double? v) => v is null ? null : Math.Round(v.Value, 2);
}
