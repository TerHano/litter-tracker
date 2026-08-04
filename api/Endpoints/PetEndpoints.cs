using LitterTracker.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace LitterTracker.Api.Endpoints;

public static class PetEndpoints
{
    public static RouteGroupBuilder MapPetEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/pets", async (LitterDbContext db, CancellationToken ct) =>
            await db.Pets
                .OrderBy(p => p.Name)
                .Select(p => new PetDto(
                    p.Id, p.Name, p.PetType, p.Breed, p.Gender,
                    p.Birthday, p.Weight, p.LastWeightReading))
                .ToListAsync(ct))
            .WithName("GetPets")
            .WithSummary("Pet profiles from the Whisker account.");

        group.MapGet("/pets/{petId}/weights", async (
            string petId,
            DateTime? from,
            DateTime? to,
            int? limit,
            LitterDbContext db,
            CancellationToken ct) =>
        {
            var query = db.PetWeightReadings.Where(w => w.PetId == petId);
            if (from is not null) query = query.Where(w => w.RecordedAt >= from);
            if (to is not null) query = query.Where(w => w.RecordedAt <= to);

            // Ascending: this feeds a time series chart directly.
            return Results.Ok(await query
                .OrderBy(w => w.RecordedAt)
                .Take(Paging.Clamp(limit))
                .Select(w => new WeightReadingDto(w.RecordedAt, w.Weight))
                .ToListAsync(ct));
        })
            .WithName("GetPetWeights")
            .WithSummary("Weight readings over time, oldest first.");

        return group;
    }
}
