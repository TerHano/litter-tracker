import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Last resort for a render-time crash.
 *
 * The per-widget states cover a request that fails: WidgetError for one
 * endpoint, IngestHealthBanner for the API being unreachable. Neither catches
 * an exception thrown while rendering -- React unmounts the whole tree for
 * that, leaving a blank page with nothing to act on and no hint that anything
 * went wrong. The dashboard renders a lot of nullable data straight off the
 * API, so one unexpected shape from the ingester is all it takes.
 *
 * Class component because there is still no hook equivalent of
 * componentDidCatch.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // No error reporting service here, so the console is the only record --
    // and without the component stack a minified trace is close to useless.
    console.error('Unhandled render error:', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div className="lt-safe bg-background flex min-h-svh items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
            <AlertTriangle
              className="size-6"
              style={{ color: 'var(--status-critical)' }}
              aria-hidden
            />
            <div className="space-y-1">
              <p className="font-medium">Something broke</p>
              <p className="text-muted-foreground text-sm">
                The page hit an error it could not recover from. Reloading
                usually clears it.
              </p>
            </div>

            {/* A full reload, not a state reset. Whatever produced the bad
                render is still in memory -- clearing the flag alone just
                crashes again on the next paint. */}
            <Button onClick={() => window.location.reload()}>
              <RotateCw data-icon="inline-start" aria-hidden />
              Reload
            </Button>

            {/* Enough to quote in a bug report, without a stack dump on
                screen. */}
            <p className="text-muted-foreground font-mono text-xs break-all">
              {this.state.error.message}
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }
}
