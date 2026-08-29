using LitterTracker.Api.Data;
using LitterTracker.Api.Endpoints;
using Microsoft.EntityFrameworkCore;
using Npgsql;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("Litter")
    ?? throw new InvalidOperationException(
        "ConnectionStrings__Litter is not configured.");

// One Npgsql data source shared by EF and the Dapper stats queries, so there
// is a single connection pool rather than two.
builder.Services.AddSingleton(_ => new NpgsqlDataSourceBuilder(connectionString).Build());

builder.Services.AddDbContext<LitterDbContext>((sp, options) =>
{
    options.UseNpgsql(sp.GetRequiredService<NpgsqlDataSource>());
    // The Python ingester is the only writer; nothing here ever saves, so
    // change tracking is pure overhead.
    options.UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking);
});

// Serialize SignalSeverity as "Critical" rather than 3 -- the frontend
// switches on it, and a renamed enum member should break loudly, not silently
// shift a number.
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(
        new System.Text.Json.Serialization.JsonStringEnumConverter()));

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();

// The stats and health-signal aggregates are the expensive queries here, and
// the dashboard polls them. The ingester only writes every few minutes, so a
// short window costs nothing in freshness.
builder.Services.AddOutputCache(options =>
    options.AddPolicy(StatsEndpoints.AggregateCachePolicy, policy => policy
        .Expire(TimeSpan.FromSeconds(60))
        // CORS headers are already on the response by the time the cache
        // captures it, so without this one origin could be served another's
        // Access-Control-Allow-Origin out of the cache.
        .SetVaryByHeader("Origin")));

const string CorsPolicy = "frontend";
builder.Services.AddCors(options => options.AddPolicy(CorsPolicy, policy =>
{
    var origins = builder.Configuration.GetSection("AllowedOrigins").Get<string[]>()
                  ?? ["http://localhost:5173"];
    policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod();
}));

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseCors(CorsPolicy);
// Must follow UseCors: the cache has to capture a response that already
// carries its CORS headers.
app.UseOutputCache();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapHealthEndpoints();

var api = app.MapGroup("/api").WithTags("litter");
api.MapRobotEndpoints();
api.MapEventEndpoints();
api.MapPetEndpoints();
api.MapStatsEndpoints();
api.MapHealthSignalsEndpoints();

app.Run();

// Exposed so an integration test project can spin the app up in-process.
public partial class Program;
