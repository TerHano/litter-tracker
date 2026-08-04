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

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();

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

app.Run();

// Exposed so an integration test project can spin the app up in-process.
public partial class Program;
