namespace LitterTracker.Api.Auth;

/// <summary>
/// Reads the `Auth` configuration section. One shared password guards the whole
/// dashboard -- there are no accounts, because there is exactly one household.
/// </summary>
public sealed class AuthOptions
{
    /// <summary>Output of `dotnet run -- hash-password`. Set via
    /// `Auth__PasswordHash` in the environment.</summary>
    public string? PasswordHash { get; init; }

    /// <summary>How long a session lasts before the password is asked for
    /// again. Sliding, so an active tab is never logged out mid-use.</summary>
    public TimeSpan SessionLifetime { get; init; } = TimeSpan.FromDays(30);

    public bool Enabled => !string.IsNullOrWhiteSpace(PasswordHash);

    public static AuthOptions Load(IConfiguration configuration, IHostEnvironment environment)
    {
        var options = configuration.GetSection("Auth").Get<AuthOptions>() ?? new AuthOptions();

        // Shipping an unauthenticated dashboard to a public droplet is the
        // exact thing this feature exists to prevent, so Production refuses to
        // start without a password. Development runs open for F5 convenience.
        if (!options.Enabled && environment.IsProduction())
        {
            throw new InvalidOperationException(
                "Auth__PasswordHash is not configured. Generate one with "
                + "`dotnet run --project api -- hash-password` and set it in .env.");
        }

        return options;
    }
}
