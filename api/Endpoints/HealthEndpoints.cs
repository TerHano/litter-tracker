using Dapper;
using Npgsql;

namespace LitterTracker.Api.Endpoints;

public static class HealthEndpoints
{
    /// <summary>How long ingest can go quiet before we call it broken. The
    /// ingester reconciles every 5 minutes by default, so three missed cycles.</summary>
    private const int StaleAfterSeconds = 900;

    public static IEndpointRouteBuilder MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/health", () => Results.Ok(new { status = "ok" }))
            .WithName("GetHealth")
            .WithSummary("Liveness. Says nothing about ingest -- use /health/ingest.");

        app.MapGet("/health/ingest", async (NpgsqlDataSource dataSource, CancellationToken ct) =>
        {
            // The failure mode of an unofficial API is silence, not an
            // exception, so this is the endpoint that actually matters.
            const string sql = """
                WITH last_good AS (
                    SELECT finished_at FROM sync_runs
                    WHERE error IS NULL AND finished_at IS NOT NULL
                    ORDER BY finished_at DESC LIMIT 1
                ),
                last_bad AS (
                    SELECT error FROM sync_runs
                    WHERE error IS NOT NULL
                    ORDER BY started_at DESC LIMIT 1
                )
                SELECT
                    (SELECT finished_at FROM last_good) AS LastSuccessfulSyncAt,
                    extract(epoch FROM now() - (SELECT finished_at FROM last_good))::double precision
                        AS SecondsSinceLastSuccess,
                    (SELECT count(*)::int FROM sync_runs
                     WHERE error IS NOT NULL AND started_at > now() - interval '1 hour')
                        AS FailuresLastHour,
                    (SELECT error FROM last_bad) AS LastError
                """;

            await using var conn = await dataSource.OpenConnectionAsync(ct);
            var row = await conn.QuerySingleAsync<IngestHealthRow>(
                new CommandDefinition(sql, cancellationToken: ct));

            // No successful sync ever recorded counts as stale, not healthy.
            var isStale = row.SecondsSinceLastSuccess is null
                          || row.SecondsSinceLastSuccess > StaleAfterSeconds;

            var dto = new IngestHealthDto(
                row.LastSuccessfulSyncAt,
                row.SecondsSinceLastSuccess,
                row.FailuresLastHour,
                row.LastError,
                isStale);

            // 503 so an uptime monitor can watch this URL without parsing JSON.
            return isStale
                ? Results.Json(dto, statusCode: StatusCodes.Status503ServiceUnavailable)
                : Results.Ok(dto);
        })
            .WithName("GetIngestHealth")
            .WithSummary("Whether the Whisker ingester is still writing. 503 when stale.");

        return app;
    }

    private record IngestHealthRow(
        DateTime? LastSuccessfulSyncAt,
        double? SecondsSinceLastSuccess,
        int FailuresLastHour,
        string? LastError);
}
