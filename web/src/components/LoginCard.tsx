import { Cat, Eye, EyeOff, LoaderCircle, RotateCw, TriangleAlert } from 'lucide-react'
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
  /** True when the initial /api/auth/session check could not reach the API. */
  unreachable?: boolean
  retrying?: boolean
  onRetrySession?: () => void
}

/**
 * The whole gate. One shared password, no accounts -- this dashboard has a
 * household, not a user table. The page it guards holds nothing until the
 * cookie exists, so nothing renders behind this card.
 */
export function LoginCard({
  onAuthenticated,
  unreachable,
  retrying,
  onRetrySession,
}: Props) {
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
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
    <div className="lt-safe [--lt-pad-x:1rem] bg-background flex min-h-svh items-center justify-center">
      <Card className="lt-enter w-full max-w-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Cat className="size-5" aria-hidden />
            Litter tracker
          </CardTitle>
          <CardDescription>Enter the password to view the dashboard.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {unreachable && !error && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-[var(--status-critical)]/40 bg-[var(--status-critical)]/5 p-3 text-sm"
            >
              <div className="flex items-start gap-2">
                <TriangleAlert
                  className="mt-0.5 size-4 shrink-0 text-[var(--status-critical)]"
                  aria-hidden
                />
                <p>Could not reach the server. Check that the API is running.</p>
              </div>
              {onRetrySession && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={onRetrySession}
                  disabled={retrying}
                  className="shrink-0"
                >
                  <RotateCw
                    className={`size-3 ${retrying ? 'animate-spin' : ''}`}
                    aria-hidden
                  />
                  Retry
                </Button>
              )}
            </div>
          )}

          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="password" className="text-sm font-medium">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  // The browser has no username to pair this with, so the
                  // password-manager hint has to be explicit.
                  autoComplete="current-password"
                  autoFocus
                  required
                  aria-invalid={error !== null}
                  aria-describedby={error ? 'login-error' : undefined}
                  // text-base below sm is not a style choice: Safari zooms the
                  // page whenever it focuses an input under 16px, so with the
                  // autoFocus above the first thing a phone user saw was the
                  // layout lurching sideways. The taller box is the 44px touch
                  // target; both revert to the desktop sizes at sm.
                  className="h-11 w-full rounded-lg border border-border bg-background pr-11 pl-3 text-base outline-none transition-all focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 sm:h-9 sm:pr-9 sm:pl-2.5 sm:text-sm dark:bg-input/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg outline-none focus-visible:ring-2 sm:w-9"
                >
                  {showPassword ? (
                    <EyeOff className="size-4" aria-hidden />
                  ) : (
                    <Eye className="size-4" aria-hidden />
                  )}
                </button>
              </div>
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
