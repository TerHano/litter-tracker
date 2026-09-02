import { Suspense, lazy, type ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * The lazy handles for plots.tsx, declared once so all four resolve to the
 * same dynamic import -- and therefore the same chunk. Declaring them next to
 * each card instead would work, but the shared-module guarantee is the whole
 * point, and it is easier to keep true from one file.
 */
const plots = () => import('@/components/charts/plots')

export const DayPlot = lazy(() =>
  plots().then((m) => ({ default: m.DayPlot })),
)
export const WeekPlot = lazy(() =>
  plots().then((m) => ({ default: m.WeekPlot })),
)
export const HourlyPlot = lazy(() =>
  plots().then((m) => ({ default: m.HourlyPlot })),
)
export const WeightPlot = lazy(() =>
  plots().then((m) => ({ default: m.WeightPlot })),
)

/**
 * The wait for the chunk, drawn as the same skeleton the card already shows
 * while its data is in flight. The two waits are concurrent and visually
 * identical, so the fetch costs nothing extra on screen -- the plot simply
 * appears when both are done.
 *
 * `height` must match the plot's own, or the card resizes as it swaps in.
 */
export function PlotFallback({
  height,
  children,
}: {
  height: string
  children: ReactNode
}) {
  return (
    <Suspense fallback={<Skeleton className={`${height} w-full`} />}>
      {children}
    </Suspense>
  )
}
