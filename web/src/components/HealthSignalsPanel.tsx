import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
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
import type { HealthSignal, HealthSignals, SignalSeverity } from '@/lib/api'
import { fullDay, dateTime } from '@/lib/format'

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
}

export function HealthSignalsPanel({ data, loading, petName }: Props) {
  const needsBaseline = data && !data.hasBaseline

  return (
    <Card>
      <CardHeader>
        <CardTitle>Health signals</CardTitle>
        <CardDescription>
          {loading || !data
            ? 'Loading…'
            : needsBaseline
              ? `${data.daysOfHistory} of ${data.baselineRequiredDays} days of history collected. Trend comparisons unlock ${
                  data.baselineReadyOn ? `on ${fullDay(data.baselineReadyOn)}` : 'once there is more data'
                }.`
              : `Compared against ${petName ?? 'this cat'}'s own ${data.baselineRequiredDays}-day baseline.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading || !data ? (
          <>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </>
        ) : (
          <>
            {data.signals.map((s) => (
              <SignalRow key={s.id} signal={s} />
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

function SignalRow({ signal }: { signal: HealthSignal }) {
  const s = SEVERITY[signal.severity]
  const Icon = s.icon
  const emphasize = signal.severity === 'Critical'

  return (
    <div
      className={
        emphasize
          ? 'flex gap-3 rounded-lg border border-[var(--status-critical)]/40 bg-[var(--status-critical)]/5 p-3'
          : 'flex gap-3 rounded-lg border p-3'
      }
    >
      <Icon
        className="mt-0.5 size-4 shrink-0"
        style={{ color: s.color }}
        aria-hidden
      />
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-medium">{signal.title}</span>
          {/* The word carries the state; the color only reinforces it. */}
          <span className="text-muted-foreground text-xs">{s.word}</span>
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
