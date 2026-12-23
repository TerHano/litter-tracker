using System.Threading.RateLimiting;
using LitterTracker.Api.Auth;
using LitterTracker.Api.Data;
using LitterTracker.Api.Endpoints;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Npgsql;

// `dotnet run --project api -- hash-password` prints a hash for .env. Handled
// before the host is built so it needs no database and no configuration.
if (args is ["hash-password", ..])
{
    return PasswordHashCommand.Run(args);
}

var builder = WebApplication.CreateBuilder(args);

// appsettings.json defines ConnectionStrings:Litter as "", so null-coalescing
// alone would let an unconfigured startup through and crash lazily on every
// request with Npgsql's "Value cannot be null. (Parameter 'Host')".
var connectionString = builder.Configuration.GetConnectionString("Litter");
if (string.IsNullOrWhiteSpace(connectionString))
{
    throw new InvalidOperationException(
        "ConnectionStrings:Litter is not configured. Set ConnectionStrings__Litter in the environment or via `dotnet user-secrets`.");
}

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

var auth = AuthOptions.Load(builder.Configuration, builder.Environment);
builder.Services.AddSingleton(auth);

builder.Services
    .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "litter.session";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Strict;
        // Development runs over plain http on localhost, where a Secure-only
        // cookie is unreliable across browsers. Everywhere else this is served
        // over TLS and the cookie must never leave on a plaintext request.
        options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
            ? CookieSecurePolicy.SameAsRequest
            : CookieSecurePolicy.Always;
        options.ExpireTimeSpan = auth.SessionLifetime;
        options.SlidingExpiration = true;

        // This is an API, not a server-rendered site: an unauthenticated call
        // must get a status code the fetch client can branch on, not a 302 to
        // a login page that does not exist here.
        options.Events.OnRedirectToLogin = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        options.Events.OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
    });

builder.Services.AddAuthorization();

// Without this the data-protection keys live in the container filesystem and
// every `docker compose up --build` silently invalidates outstanding cookies.
// The compose file mounts a volume here.
var keyRing = builder.Configuration["Auth:KeyRingPath"];
if (!string.IsNullOrWhiteSpace(keyRing))
{
    builder.Services.AddDataProtection()
        .PersistKeysToFileSystem(new DirectoryInfo(keyRing))
        .SetApplicationName("litter-tracker");
}

// One shared password is inherently guessable, so the login endpoint gets a
// hard ceiling per client. Everything else is unmetered.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy(AuthEndpoints.LoginRateLimitPolicy, ctx =>
        RateLimitPartition.GetFixedWindowLimiter(
            ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(5),
                QueueLimit = 0,
            }));
});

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
    // AllowCredentials so the session cookie survives a cross-origin setup.
    // Legal only because the origins are enumerated rather than "*".
    policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod().AllowCredentials();
}));

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseCors(CorsPolicy);
app.UseRateLimiter();

app.UseAuthentication();
app.UseAuthorization();

// Must follow UseCors: the cache has to capture a response that already
// carries its CORS headers. Must also follow UseAuthorization, or a cached
// aggregate would be replayed to an anonymous caller before the auth check
// ever runs.
app.UseOutputCache();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapAuthEndpoints(auth);
app.MapHealthEndpoints(auth);

// RequireAuthorization is a no-op when no password is configured, which is the
// only way the API runs outside Production.
var api = app.MapGroup("/api").WithTags("litter");
if (auth.Enabled)
{
    api.RequireAuthorization();
}
api.MapRobotEndpoints();
api.MapEventEndpoints();
api.MapPetEndpoints();
api.MapStatsEndpoints();
api.MapHealthSignalsEndpoints();
api.MapNotificationEndpoints();

app.Run();
return 0;

// Exposed so an integration test project can spin the app up in-process.
public partial class Program;
