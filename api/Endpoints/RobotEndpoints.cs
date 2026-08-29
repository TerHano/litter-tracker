using System.Linq.Expressions;
using LitterTracker.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace LitterTracker.Api.Endpoints;

public static class RobotEndpoints
{
    public static RouteGroupBuilder MapRobotEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/robots", async (LitterDbContext db, CancellationToken ct) =>
            await db.Robots
                .OrderBy(r => r.Name)
                .Select(r => new RobotDto(
                    r.Id, r.Serial, r.Name, r.Model, r.SetupDate, r.Timezone, r.LastSeenAt))
                .ToListAsync(ct))
            .WithName("GetRobots")
            .WithSummary("All units on the Whisker account.");

        group.MapGet("/robots/{robotId}/current", async (
            string robotId, LitterDbContext db, CancellationToken ct) =>
        {
            var state = await LatestState(db, robotId).FirstOrDefaultAsync(ct);
            return state is null ? Results.NotFound() : Results.Ok(state);
        })
            .WithName("GetCurrentState")
            .WithSummary("Most recent state snapshot for a unit.");

        group.MapGet("/robots/{robotId}/states", async (
            string robotId,
            DateTime? from,
            DateTime? to,
            int? limit,
            LitterDbContext db,
            CancellationToken ct) =>
        {
            var query = db.RobotStates.Where(s => s.RobotId == robotId);
            if (from is not null) query = query.Where(s => s.ObservedAt >= from);
            if (to is not null) query = query.Where(s => s.ObservedAt <= to);

            return Results.Ok(await query
                .OrderByDescending(s => s.ObservedAt)
                .Take(Paging.Clamp(limit))
                .Select(ToDto)
                .ToListAsync(ct));
        })
            .WithName("GetStates")
            .WithSummary("State history. Rows exist only where something changed.");

        return group;
    }

    private static IQueryable<RobotStateDto> LatestState(LitterDbContext db, string robotId) =>
        db.RobotStates
            .Where(s => s.RobotId == robotId)
            .OrderByDescending(s => s.ObservedAt)
            .ThenByDescending(s => s.Id)
            .Select(ToDto);

    /// <summary>An expression, not a method: EF can only translate the former
    /// into a SELECT column list. Written as a method it becomes a client-side
    /// call, and every row arrives whole -- including the raw jsonb payload
    /// this DTO never reads.</summary>
    private static readonly Expression<Func<Models.RobotState, RobotStateDto>> ToDto = s =>
        new RobotStateDto(
            s.ObservedAt, s.StatusCode, s.StatusText, s.IsOnline, s.IsSleeping,
            s.LitterLevel, s.LitterLevelCalculated, s.LitterLevelState,
            s.WasteDrawerLevel, s.IsWasteDrawerFull, s.CycleCount,
            s.CyclesAfterDrawerFull, s.CycleCapacity, s.ScoopsSavedCount,
            s.PetWeight, s.PowerStatus, s.Firmware);
}

public static class Paging
{
    public const int DefaultLimit = 500;
    public const int MaxLimit = 5000;

    /// <summary>Bound client-supplied limits so one request can't pull the
    /// whole table.</summary>
    public static int Clamp(int? limit) =>
        limit is null or < 1 ? DefaultLimit : Math.Min(limit.Value, MaxLimit);
}
