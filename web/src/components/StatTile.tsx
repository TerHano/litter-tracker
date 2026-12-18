import type { ComponentType, ReactNode } from 'react'
import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useChangeKey } from '@/hooks/useMotion'
import { cn } from '@/lib/utils'

interface StatTileProps {
  label: string
  /** Decorative only -- the label always states the meaning, so the icon is
   *  a scanning aid and never the sole carrier of information. */
  icon?: ComponentType<{ className?: string }>
  value: ReactNode
  /**
   * Marks the value as something other than a direct measurement -- e.g.
   * "Projected". Sits beside the label, above the number, so it is read
   * before the value rather than as a footnote to it. Tiles in a row look
   * alike, so a derived figure needs to say so on its face.
   */
  qualifier?: string
  /** Signed change vs a named period. Omit when there's nothing to compare. */
  delta?: { value: number; label: string } | null
  /** Whether a rise is good. Litter going up is good; visits are neutral. */
  direction?: 'up-good' | 'up-bad' | 'neutral'
  hint?: ReactNode
  loading?: boolean
}

export function StatTile({
  label,
  icon: Icon,
  value,
  qualifier,
  delta,
  direction = 'neutral',
  hint,
  loading,
}: StatTileProps) {
  // Keyed remount replays the CSS animation; the key only advances when the
  // rendered value differs, so a poll returning the same number stays still.
  const changeKey = useChangeKey(loading ? null : String(value))

  return (
    <Card className="gap-0 py-4 transition-shadow duration-200 hover:shadow-md">
      <CardContent className="px-4">
        {/* Wraps rather than truncates: on a two-column phone layout the label
            and the badge together are wider than the tile, and a clipped
            "Project..." would defeat the point of having it. */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            {Icon && <Icon className="size-3.5" aria-hidden />}
            {label}
          </p>
          {!loading && qualifier && (
            <Badge
              variant="outline"
              className="text-muted-foreground font-normal"
            >
              {qualifier}
            </Badge>
          )}
        </div>
        {loading ? (
          <Skeleton className="mt-2 h-7 w-20 sm:h-8" />
        ) : (
          // Proportional figures: tabular-nums makes a large standalone number
          // look loose. Tabular is for columns, not display values.
          <p
            key={changeKey}
            className="lt-changed mt-1 text-2xl font-semibold tracking-tight sm:text-3xl"
          >
            {value}
          </p>
        )}
        {!loading && delta && <Delta {...delta} direction={direction} />}
        {!loading && hint && (
          <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
        )}
      </CardContent>
    </Card>
  )
}

function Delta({
  value,
  label,
  direction,
}: {
  value: number
  label: string
  direction: 'up-good' | 'up-bad' | 'neutral'
}) {
  const rounded = Math.round(value * 10) / 10
  const flat = rounded === 0
  const Icon = flat ? Minus : rounded > 0 ? ArrowUp : ArrowDown

  // Direction × whether up is good. Neutral measures stay in muted ink rather
  // than borrowing a status color they haven't earned.
  const tone =
    direction === 'neutral' || flat
      ? 'text-muted-foreground'
      : (rounded > 0) === (direction === 'up-good')
        ? 'text-[var(--status-good)]'
        : 'text-[var(--status-critical)]'

  return (
    <p className={cn('mt-1 flex items-center gap-1 text-xs', tone)}>
      <Icon className="size-3" aria-hidden />
      <span>
        {flat ? 'No change' : `${rounded > 0 ? '+' : ''}${rounded}`} {label}
      </span>
    </p>
  )
}
