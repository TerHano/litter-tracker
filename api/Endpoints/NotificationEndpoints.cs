using Dapper;
using Npgsql;

namespace LitterTracker.Api.Endpoints;

/// <summary>
/// Notification preferences, read and written by the settings page.
///
/// This is the one place the API writes, and the deviation is deliberate: the
/// "Python owns every write" rule exists so two services never race over
/// ingested data. These rows are not ingested data -- they are user
/// preferences the ingester only ever reads. The write is confined to
/// notification_settings and notification_config; the catalog, the alerts, and
/// every table from migration 001 stay read-only here, and the schema is still
/// owned by the ingester's migrations.
/// </summary>
public static class NotificationEndpoints
{
    public static RouteGroupBuilder MapNotificationEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/notifications/settings", async (
            NpgsqlDataSource dataSource,
            IConfiguration config,
            CancellationToken ct) =>
        {
            await using var conn = await dataSource.OpenConnectionAsync(ct);

            var cfg = await conn.QuerySingleAsync<NotificationConfigDto>(new CommandDefinition(
                """
                SELECT enabled AS Enabled,
                       quiet_hours_start AS QuietHoursStart,
                       quiet_hours_end   AS QuietHoursEnd,
                       digest_hour       AS DigestHour,
                       drawer_alert_percent AS DrawerAlertPercent
                FROM notification_config WHERE id = 1
                """, cancellationToken: ct));

            var kinds = await conn.QueryAsync<NotificationKindDto>(new CommandDefinition(
                """
                SELECT kind AS Kind, label AS Label, description AS Description,
                       severity AS Severity, enabled AS Enabled,
                       default_enabled AS DefaultEnabled
                FROM notification_prefs
                ORDER BY sort_order
                """, cancellationToken: ct));

            return Results.Ok(new NotificationSettingsDto(
                cfg, kinds.ToList(), IsDeliveryConfigured(config)));
        })
            .WithName("GetNotificationSettings")
            .WithSummary("Notification catalog with the user's toggles.");

        group.MapPut("/notifications/settings", async (
            UpdateNotificationSettingsRequest request,
            NpgsqlDataSource dataSource,
            CancellationToken ct) =>
        {
            if (request.Config is { } c)
            {
                if (!IsHourOrNull(c.QuietHoursStart) || !IsHourOrNull(c.QuietHoursEnd))
                    return Results.BadRequest("Quiet hours must be between 0 and 23.");
                if (c.DigestHour is < 0 or > 23)
                    return Results.BadRequest("Digest hour must be between 0 and 23.");
                // Mirrors the CHECK in migration 006, so a bad value is a 400
                // with a reason rather than a constraint violation and a 500.
                if (c.DrawerAlertPercent is < 10 or > 100)
                    return Results.BadRequest("Drawer alert level must be between 10 and 100.");
            }

            await using var conn = await dataSource.OpenConnectionAsync(ct);
            await using var tx = await conn.BeginTransactionAsync(ct);

            if (request.Config is { } cfg)
            {
                await conn.ExecuteAsync(new CommandDefinition(
                    """
                    UPDATE notification_config
                       SET enabled           = @Enabled,
                           quiet_hours_start = @QuietHoursStart,
                           quiet_hours_end   = @QuietHoursEnd,
                           digest_hour       = @DigestHour,
                           drawer_alert_percent = @DrawerAlertPercent,
                           updated_at        = now()
                     WHERE id = 1
                    """, cfg, tx, cancellationToken: ct));
            }

            if (request.Kinds is { Count: > 0 } kinds)
            {
                foreach (var (kind, enabled) in kinds)
                {
                    try
                    {
                        await conn.ExecuteAsync(new CommandDefinition(
                            """
                            INSERT INTO notification_settings (kind, enabled)
                            VALUES (@kind, @enabled)
                            ON CONFLICT (kind) DO UPDATE
                                SET enabled = EXCLUDED.enabled, updated_at = now()
                            """, new { kind, enabled }, tx, cancellationToken: ct));
                    }
                    // The foreign key is what stops a stale client writing a
                    // toggle nothing will ever read. That is a bad request,
                    // not a server fault, so it must not surface as a 500.
                    catch (PostgresException e) when (e.SqlState == PostgresErrorCodes.ForeignKeyViolation)
                    {
                        await tx.RollbackAsync(ct);
                        return Results.BadRequest($"Unknown notification kind '{kind}'.");
                    }
                }
            }

            await tx.CommitAsync(ct);
            return Results.NoContent();
        })
            .WithName("UpdateNotificationSettings")
            .WithSummary("Toggle notifications, quiet hours, the daily digest, and the drawer alert level.");

        group.MapGet("/notifications/alerts", async (
            int? limit,
            NpgsqlDataSource dataSource,
            CancellationToken ct) =>
        {
            await using var conn = await dataSource.OpenConnectionAsync(ct);
            var alerts = await conn.QueryAsync<NotificationAlertDto>(new CommandDefinition(
                """
                SELECT id AS Id, kind AS Kind, severity AS Severity, title AS Title,
                       body AS Body, raised_at AS RaisedAt, notified_at AS NotifiedAt,
                       cleared_at AS ClearedAt, notify_error AS NotifyError
                FROM health_alerts
                ORDER BY raised_at DESC
                LIMIT @limit
                """,
                new { limit = Paging.Clamp(limit) }, cancellationToken: ct));

            return Results.Ok(alerts.ToList());
        })
            .WithName("GetNotificationAlerts")
            .WithSummary("Recently raised health alerts, newest first.");

        return group;
    }

    private static bool IsHourOrNull(int? hour) => hour is null or (>= 0 and <= 23);

    /// <summary>The ingester owns delivery, so the API can only report whether
    /// a topic is configured. Compose passes NTFY_TOPIC to both containers for
    /// exactly this -- the API never sends anything.</summary>
    private static bool IsDeliveryConfigured(IConfiguration config) =>
        !string.IsNullOrWhiteSpace(config["NTFY_TOPIC"]);
}
