import type { ComponentType, ReactNode } from 'react'
import {
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

interface Props {
  title: ReactNode
  icon?: ComponentType<{ className?: string }>
  description: ReactNode
  /** Tabs, range selects, etc. */
  actions?: ReactNode
}

/**
 * Card header whose controls wrap below the title on narrow screens.
 *
 * shadcn's CardAction pins controls to a second grid column at every width, so
 * on a phone the title was squeezed into a sliver -- "Visits over time" wrapped
 * onto three lines (66px tall at 390px versus 22px at 768px). Overriding the
 * header to a flex column lets the controls drop to their own row instead.
 */
export function CardToolbar({ title, icon: Icon, description, actions }: Props) {
  return (
    <CardHeader className="block">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-[14rem] flex-1 space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            {Icon && <Icon className="text-muted-foreground size-4" aria-hidden />}
            {title}
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        )}
      </div>
    </CardHeader>
  )
}
