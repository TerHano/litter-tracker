import { AlertTriangle, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Props {
  /** What failed, in the user's terms -- not the endpoint name. */
  what: string
  onRetry?: () => void
  height?: string
}

/**
 * Per-widget failure state. Without this a single failing request leaves its
 * card showing a skeleton forever, which reads as "still loading" rather than
 * "this is broken" -- the global banner only covers the API being unreachable
 * altogether.
 */
export function WidgetError({ what, onRetry, height = 'h-[220px]' }: Props) {
  return (
    <div
      role="alert"
      className={`flex ${height} flex-col items-center justify-center gap-3 text-center`}
    >
      <AlertTriangle
        className="size-5"
        style={{ color: 'var(--status-critical)' }}
        aria-hidden
      />
      {/* No "the rest is fine" reassurance: when the whole API is down that
          claim is false, and the global banner already explains the scope. */}
      <p className="text-sm font-medium">Couldn't load {what}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCw className="size-3.5" aria-hidden />
          Try again
        </Button>
      )}
    </div>
  )
}
