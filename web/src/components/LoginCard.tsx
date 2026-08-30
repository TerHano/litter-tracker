import { Cat, LoaderCircle, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ApiError, api } from '@/lib/api'

interface Props {
  /** Called once the API has accepted the password and set the cookie. */
  onAuthenticated: () => void
}

/**
 * The whole gate. One shared password, no accounts -- this dashboard has a
 * household, not a user table. The page it guards holds nothing until the
 * cookie exists, so nothing renders behind this card.
 */
export function LoginCard({ onAuthenticated }: Props) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return

    setPending(true)
    setError(null)
    try {
      await api.login(password)
      setPassword('')
      onAuthenticated()
    } catch (err) {
      // 429 is the API's login rate limit. Saying so is better than repeating
      // "incorrect password" at someone who typed it right on the ninth try.
      setError(
        err instanceof ApiError && err.status === 429
          ? 'Too many attempts. Wait a few minutes and try again.'
          : err instanceof ApiError && err.status === 401
            ? 'Incorrect password.'
            : 'Could not reach the server. Try again.',
      )
      setPending(false)
    }
  }

  return (
    <div className="bg-background flex min-h-svh items-center justify-center px-4">
      <Card className="lt-enter w-full max-w-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cat className="size-5" aria-hidden />
            Litter tracker
          </CardTitle>
          <CardDescription>Enter the password to view the dashboard.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="password" className="text-sm font-medium">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                // The browser has no username to pair this with, so the
                // password-manager hint has to be explicit.
                autoComplete="current-password"
                autoFocus
                required
                aria-invalid={error !== null}
                aria-describedby={error ? 'login-error' : undefined}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm outline-none transition-all focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30"
              />
            </div>

            {error && (
              <p
                id="login-error"
                role="alert"
                className="text-destructive flex items-center gap-1.5 text-sm"
              >
                <TriangleAlert className="size-4 shrink-0" aria-hidden />
                {error}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={pending}>
              {pending && <LoaderCircle className="animate-spin" aria-hidden />}
              {pending ? 'Checking' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
