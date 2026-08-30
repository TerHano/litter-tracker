using System.Security.Cryptography;

namespace LitterTracker.Api.Auth;

/// <summary>
/// PBKDF2 hashing for the single shared dashboard password. Deliberately not
/// ASP.NET Identity: there are no user accounts here, just one secret that has
/// to survive sitting in a droplet's .env file in hashed form.
/// </summary>
public static class PasswordHash
{
    private const int SaltBytes = 16;
    private const int HashBytes = 32;
    private const int Iterations = 210_000; // OWASP's 2023 floor for PBKDF2-SHA256.
    private static readonly HashAlgorithmName Algorithm = HashAlgorithmName.SHA256;

    /// <summary>Encodes as `pbkdf2-sha256$iterations$salt$hash`, both parts
    /// base64. Self-describing so an old hash stays verifiable if the
    /// iteration count is raised later.</summary>
    public static string Create(string password)
    {
        var salt = RandomNumberGenerator.GetBytes(SaltBytes);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, salt, Iterations, Algorithm, HashBytes);
        return $"pbkdf2-sha256${Iterations}${Convert.ToBase64String(salt)}${Convert.ToBase64String(hash)}";
    }

    /// <summary>False for a malformed or unrecognised hash rather than
    /// throwing -- a typo in .env must lock the dashboard, not 500 it.</summary>
    public static bool Verify(string password, string encoded)
    {
        var parts = encoded.Split('$');
        if (parts.Length != 4 || parts[0] != "pbkdf2-sha256") return false;
        if (!int.TryParse(parts[1], out var iterations) || iterations <= 0) return false;

        byte[] salt, expected;
        try
        {
            salt = Convert.FromBase64String(parts[2]);
            expected = Convert.FromBase64String(parts[3]);
        }
        catch (FormatException)
        {
            return false;
        }

        var actual = Rfc2898DeriveBytes.Pbkdf2(
            password, salt, iterations, Algorithm, expected.Length);
        return CryptographicOperations.FixedTimeEquals(actual, expected);
    }
}
