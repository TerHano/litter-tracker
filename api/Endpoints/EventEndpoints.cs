using LitterTracker.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace LitterTracker.Api.Endpoints;

public static class EventEndpoints
{
    /// <summary>LitterBoxStatus codes worth surfacing, mapped to readable text.
    /// Anything not listed still comes through with its raw code.</summary>
    public static readonly IReadOnlyDictionary<string, string> ActionLabels =
        new Dictionary<string, string>
        {
            ["CD"] = "Cat detected",
            ["CCP"] = "Clean cycle in progress",
            ["CCC"] = "Clean cycle complete",
            ["CSI"] = "Cat sensor interrupted",
            ["CST"] = "Cat sensor timing",
            ["CSF"] = "Cat sensor fault",
            ["RDY"] = "Ready",
            ["DFS"] = "Drawer full",
            ["DF1"] = "Drawer full (warning 1)",
            ["DF2"] = "Drawer full (warning 2)",
            ["BR"] = "Bonnet removed",
            ["PD"] = "Pinch detect",
            ["OTF"] = "Over-torque fault",
            ["HPF"] = "Home position fault",
            ["DPF"] = "Dump position fault",
            ["DHF"] = "Dump home position fault",
            ["P"] = "Paused",
            ["OFF"] = "Off",
            ["OFFLINE"] = "Offline",
            ["EC"] = "Empty cycle",
            ["PWRU"] = "Power up",
            ["PWRD"] = "Power down",
            // Codes that used to carry their value inline, before migration
            // 003 split the number into action_value.
            ["Clean Cycles"] = "Clean cycle count",
            ["Pet Weight Recorded"] = "Pet weight recorded",
            ["Litter Dispensed"] = "Litter dispensed",
            ["DFILevelPercent"] = "Waste drawer level reported",
        };

    /// <summary>The event that marks one visit by the cat.</summary>
    public const string CatDetectedCode = "CD";

    /// <summary>One completed clean cycle. Counted rather than read off the
    /// unit's own <c>cycle_count</c> odometer, because that only tells you the
    /// lifetime total -- this is what gives a rate over a window.</summary>
    public const string CleanCycleCompleteCode = "CCC";

    public static RouteGroupBuilder MapEventEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/robots/{robotId}/events", async (
            string robotId,
            DateTime? from,
            DateTime? to,
            string? action,
            int? limit,
            LitterDbContext db,
            CancellationToken ct) =>
        {
            var query = db.RobotEvents.Where(e => e.RobotId == robotId);
            if (from is not null) query = query.Where(e => e.OccurredAt >= from);
            if (to is not null) query = query.Where(e => e.OccurredAt <= to);
            if (!string.IsNullOrWhiteSpace(action))
            {
                var codes = action.Split(',', StringSplitOptions.RemoveEmptyEntries
                                              | StringSplitOptions.TrimEntries)
                                  .Select(c => c.ToUpperInvariant())
                                  .ToArray();
                query = query.Where(e => codes.Contains(e.ActionCode));
            }

            var rows = await query
                .OrderByDescending(e => e.OccurredAt)
                .Take(Paging.Clamp(limit))
                .Select(e => new
                {
                    e.OccurredAt,
                    e.ActionCode,
                    e.ActionText,
                    e.ActionValue,
                    e.ActionUnit,
                })
                .ToListAsync(ct);

            return Results.Ok(rows.Select(e => new RobotEventDto(
                e.OccurredAt,
                e.ActionCode,
                ActionLabels.TryGetValue(e.ActionCode, out var label) ? label : e.ActionText,
                e.ActionValue,
                e.ActionUnit)));
        })
            .WithName("GetEvents")
            .WithSummary("Activity events. Filter with ?action=CD for cat visits.");

        group.MapGet("/actions", () => Results.Ok(ActionLabels))
            .WithName("GetActionLabels")
            .WithSummary("Known LitterBoxStatus codes and their meanings.");

        return group;
    }
}
