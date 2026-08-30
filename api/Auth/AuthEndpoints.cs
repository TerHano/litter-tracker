using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.RateLimiting;

namespace LitterTracker.Api.Auth;

public static class AuthEndpoints
{
    /// <summary>Rate-limiter partition for the login endpoint.</summary>
    public const string LoginRateLimitPolicy = "login";

    public static IEndpointRouteBuilder MapAuthEndpoints(
        this IEndpointRouteBuilder app, AuthOptions auth)
    {
        var group = app.MapGroup("/api/auth").WithTags("auth").AllowAnonymous();

        // Polled by the SPA on boot to decide between the login card and the
        // dashboard. Anonymous by design -- it reports only whether the caller
        // is signed in, never anything about the data behind the wall.
        group.MapGet("/session", (HttpContext ctx) => Results.Ok(
            new SessionDto(auth.Enabled, !auth.Enabled || ctx.User.Identity?.IsAuthenticated == true)))
            .WithName("GetSession")
            .WithSummary("Whether a password is required, and whether this caller has entered it.");

        group.MapPost("/login", async (LoginRequest body, HttpContext ctx) =>
        {
            if (!auth.Enabled)
            {
                // Nothing to sign in to. Reported as success so a stale tab
                // pointed at an unconfigured dev instance still lands on the
                // dashboard rather than looping on the login card.
                return Results.Ok(new SessionDto(false, true));
            }

            if (string.IsNullOrEmpty(body.Password)
                || !PasswordHash.Verify(body.Password, auth.PasswordHash!))
            {
                return Results.Problem(
                    title: "Incorrect password.", statusCode: StatusCodes.Status401Unauthorized);
            }

            var identity = new ClaimsIdentity(
                [new Claim(ClaimTypes.Name, "dashboard")],
                CookieAuthenticationDefaults.AuthenticationScheme);

            await ctx.SignInAsync(
                CookieAuthenticationDefaults.AuthenticationScheme,
                new ClaimsPrincipal(identity),
                // Persistent so closing the tab does not sign you out; the
                // cookie's own expiry is what ends the session.
                new AuthenticationProperties { IsPersistent = true });

            return Results.Ok(new SessionDto(true, true));
        })
            .RequireRateLimiting(LoginRateLimitPolicy)
            .WithName("Login")
            .WithSummary("Exchange the shared password for a session cookie.");

        group.MapPost("/logout", async (HttpContext ctx) =>
        {
            await ctx.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.Ok(new SessionDto(auth.Enabled, !auth.Enabled));
        })
            .WithName("Logout")
            .WithSummary("Clear the session cookie.");

        return app;
    }
}

public record LoginRequest(string? Password);

/// <summary><paramref name="AuthRequired"/> is false only when no password is
/// configured, which the API permits outside Production.</summary>
public record SessionDto(bool AuthRequired, bool Authenticated);
