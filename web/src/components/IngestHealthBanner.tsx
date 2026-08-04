import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { useIngestHealth } from '@/hooks/useLitterData'
import { relativeAge } from '@/lib/format'

/**
 * The most important thing on the page. An unofficial API fails by going
 * silent, so "no new data" must never look like "the cat didn't go."
 *
 * Status color is always paired with an icon and a text label -- never carried
 * by hue alone.
 */
export function IngestHealthBanner() {
  const { data, isError } = useIngestHealth()

  if (isError) {
    return (
      <Alert
        role="status"
        className="border-[var(--status-critical)]/40 bg-[var(--status-critical)]/5"
      >
        <AlertTriangle className="size-4 text-[var(--status-critical)]" />
        <AlertTitle>API unreachable</AlertTitle>
        <AlertDescription>
          The dashboard could not reach the API. Data below may be out of date.
        </AlertDescription>
      </Alert>
    )
  }

  if (!data) return null

  if (data.isStale) {
    return (
      <Alert
        role="status"
        className="border-[var(--status-critical)]/40 bg-[var(--status-critical)]/5"
      >
        <AlertTriangle className="size-4 text-[var(--status-critical)]" />
        <AlertTitle>Ingest stalled</AlertTitle>
        <AlertDescription className="space-y-1">
          <p>
            Last successful sync {relativeAge(data.secondsSinceLastSuccess)}.
            Everything below is history, not current.
          </p>
          {data.lastError && (
            <p className="font-mono text-xs break-all">{data.lastError}</p>
          )}
          {data.failuresLastHour > 0 && (
            <p>
              {data.failuresLastHour} failed{' '}
              {data.failuresLastHour === 1 ? 'attempt' : 'attempts'} in the last
              hour.
            </p>
          )}
        </AlertDescription>
      </Alert>
    )
  }

  // Healthy state stays quiet -- one muted line, not a green banner competing
  // with the actual content.
  return (
    <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
      <CheckCircle2 className="size-3.5 text-[var(--status-good)]" />
      <span>Ingest healthy — synced {relativeAge(data.secondsSinceLastSuccess)}</span>
    </p>
  )
}
