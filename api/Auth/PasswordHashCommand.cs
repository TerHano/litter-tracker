namespace LitterTracker.Api.Auth;

/// <summary>
/// `dotnet run --project api -- hash-password [password]`. Prints the .env line
/// to paste. Runs before the host is built, so it needs no database.
/// </summary>
public static class PasswordHashCommand
{
    public static int Run(string[] args)
    {
        // Passing the password as an argument leaves it in shell history, so
        // the argument form is only a convenience for scripts; interactive use
        // reads it from the console instead.
        var password = args.Length > 1 ? args[1] : Prompt();

        if (string.IsNullOrWhiteSpace(password))
        {
            Console.Error.WriteLine("No password given.");
            return 1;
        }

        Console.WriteLine();
        Console.WriteLine("Add this to .env (the plaintext password is not stored anywhere):");
        Console.WriteLine();
        Console.WriteLine($"AUTH_PASSWORD_HASH={PasswordHash.Create(password)}");
        Console.WriteLine();
        return 0;
    }

    private static string? Prompt()
    {
        Console.Write("Dashboard password: ");
        // Console.ReadLine echoes. Read key by key so a shoulder-surfer, or a
        // screen share, does not get the password for free.
        var chars = new List<char>();
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter) break;
            if (key.Key == ConsoleKey.Backspace)
            {
                if (chars.Count > 0) chars.RemoveAt(chars.Count - 1);
                continue;
            }
            if (!char.IsControl(key.KeyChar)) chars.Add(key.KeyChar);
        }
        Console.WriteLine();
        return new string(chars.ToArray());
    }
}
