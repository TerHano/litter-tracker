import { CalendarClock } from 'lucide-react'
import { StatTile } from '@/components/StatTile'
import type { DrawerForecast } from '@/lib/api'
import { monthDayYear, projectedDaysLabel } from '@/lib/format'

interface DrawerForecastTileProps {
  data?: DrawerForecast
  loading?: boolean
}

/**
 * When the waste drawer will need emptying, projected from how fast it has
 * been filling. Emptying isn't reported as an event, so both the cycle
 * boundaries and the rate are inferred server-side -- see
 * /stats/drawer-forecast.
 *
 * This tile sits in a row of measured values, and the whole design problem is
 * that it isn't one. Four things say so: the badge above the number, the tilde
 * in it, "Around" before the date, and the caption naming the rate it was
 * derived from -- which also separates a rate measured since the last emptying
 * from one carried over from previous fills. None of them carries the point
 * alone.
 */
export function DrawerForecastTile({ data, loading }: DrawerForecastTileProps) {
  const days = data?.daysUntilFull
  const projected = days !== null && days !== undefined

  return (
    <StatTile
      label="Drawer full in"
      icon={CalendarClock}
      value={projected ? projectedDaysLabel(days) : '--'}
      // One word for both bases. The badge's job is "this is not a
      // measurement"; how strong the projection is takes a sentence, and the
      // caption below already gives it one. With no rate there is no claim to
      // qualify, so no badge.
      qualifier={projected ? 'Projected' : undefined}
      hint={
        data && (
          <>
            {projected && data.fullAt && `Around ${monthDayYear(data.fullAt)} · `}
            {data.note}
          </>
        )
      }
      loading={loading}
    />
  )
}
