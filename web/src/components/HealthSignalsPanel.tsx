import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  HeartPulse,
  HelpCircle,
} from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { WidgetError } from '@/components/WidgetError'
import type { HealthSignal, HealthSignals, SignalSeverity } from '@/lib/api'
import { dateTime } from '@/lib/format'

/** Status colors are reserved and always ship with an icon and a word, so
 *  severity is never carried by hue alone. */
const SEVERITY = {
  Critical: {
    icon: CircleAlert,
    color: 'var(--status-critical)',
    word: 'Needs attention',
  },
  Warning: {
    icon: AlertTriangle,
    color: 'var(--status-warning)',
    word: 'Worth watching',
  },
  Ok: { icon: CheckCircle2, color: 'var(--status-good)', word: 'Normal' },
  // Deliberately not green: "we can't tell yet" is not "everything is fine".
  Unknown: {
    icon: HelpCircle,
    color: 'var(--muted-foreground)',
    word: 'Not enough data',
  },
} as const satisfies Record<SignalSeverity, unknown>

interface Props {
  data: HealthSignals | undefined
  loading: boolean
  petName?: string | null
  isError?: boolean
  onRetry?: () => void
}

export function HealthSignalsPanel({ data, loading, petName, isError, onRetry }: Props) {
  const needsBaseline = data && !data.hasBaseline

  // Given more visual weight than the charts: this panel is the reason the
  // project exists, and previously read as just another card. Card uses ring-1
  // rather than border, so emphasis overrides the ring color.
  return (
    <Card className="ring-foreground/20 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg"><HeartPulse className="text-muted-foreground size-4" aria-hidden />Health signals</CardTitle>
        <CardDescription>
          {/* The collecting-data explanation lives in BaselineProgress at the
              top of the page now, so this stays short either way. */}
          {/* isError first: a failed query is also "pending" with no data, so
              checking loading first would label a failure as "Loading…". */}
          {isError
            ? 'Unavailable'
            : loading || !data
              ? 'Loading…'
              : needsBaseline
                ? 'Watching for anything that needs attention today.'
                : `Compared against ${petName ?? 'this cat'}'s own ${data.baselineRequiredDays}-day baseline.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isError ? (
          <WidgetError what="health signals" onRetry={onRetry} height="h-[180px]" />
        ) : loading || !data ? (
          <>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </>
        ) : (
          <>
            {data.signals.map((s, idx) => (
              <SignalRow key={s.id} signal={s} index={idx} />
            ))}
            <p className="text-muted-foreground border-t pt-3 text-xs">
              These are prompts to look closer, not diagnoses. Litter box data
              can't see water intake, appetite, or stool consistency.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function SignalRow({
  signal,
  index,
}: {
  signal: HealthSignal
  index: number
}) {
  const s = SEVERITY[signal.severity]
  const Icon = s.icon
  const rowTone =
    signal.severity === 'Critical'
      ? 'border-[var(--status-critical)]/40 bg-[var(--status-critical)]/5'
      : signal.severity === 'Warning'
        ? 'border-[var(--status-warning)]/40 bg-[var(--status-warning)]/5'
        : ''
  const wordTone =
    signal.severity === 'Critical' || signal.severity === 'Warning'
      ? 'text-foreground font-medium'
      : 'text-muted-foreground'

  return (
    <div
      style={{ animationDelay: `${index * 90}ms` }}
      className={`lt-row flex gap-3 rounded-lg border p-3 ${rowTone}`}
    >
      <Icon
        className="mt-0.5 size-4 shrink-0"
        style={{ color: s.color }}
        aria-hidden
      />
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-medium">{signal.title}</span>
          {/* The word carries the state; the color only reinforces it. Warning
              and critical use foreground ink rather than yellow/red text so
              contrast holds in both light and dark modes. */}
          <span className={`text-xs ${wordTone}`}>{s.word}</span>
        </div>
        <p className="text-muted-foreground text-sm">{signal.detail}</p>
        {signal.observedAt && (
          <p className="text-muted-foreground text-xs tabular-nums">
            Last seen {dateTime(signal.observedAt)}
          </p>
        )}
      </div>
    </div>
  )
}
