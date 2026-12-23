import { useState } from 'react'
import { ListOrdered, LoaderCircle } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { CardToolbar } from '@/components/CardToolbar'
import { WidgetError } from '@/components/WidgetError'
import { useEvents } from '@/hooks/useLitterData'
import { dateTime } from '@/lib/format'
import { iconForAction } from '@/lib/eventIcons'

/** Codes that mean something went wrong, as opposed to routine operation. */
const FAULT_CODES = new Set([
  'CSF',
  'BR',
  'PD',
  'OTF',
  'HPF',
  'DPF',
  'DHF',
  'OFFLINE',
])

const NOTABLE_CODES = new Set(['CD', 'DFS', 'DF1', 'DF2'])

/** Server-side action filters. Every code here is uppercase to match the
 *  API's case-normalised filter in EventEndpoints.cs. */
const FILTER_ACTIONS = {
  all: undefined,
  visits: 'CD',
  alerts: 'CSF,BR,PD,OTF,HPF,DPF,DHF,OFFLINE,DFS,DF1,DF2',
} as const

type EventFilter = keyof typeof FILTER_ACTIONS

const LIMIT_STEPS = [25, 75, 200] as const

interface Props {
  robotId: string | undefined
  /** The robots query failed, so robotId will never arrive. */
  unavailable?: boolean
  onRetry?: () => void
}

/** The table view. Also the accessible fallback for the charts above -- every
 *  event is readable as text, not only as a mark. */
export function EventsTable({ robotId, unavailable, onRetry }: Props) {
  const [filter, setFilter] = useState<EventFilter>('all')
  const [stepIndex, setStepIndex] = useState(0)
  const limit = LIMIT_STEPS[stepIndex]

  const query = useEvents(robotId, { limit, action: FILTER_ACTIONS[filter] })
  const { data, isPending: loading, isPlaceholderData, isFetching } = query
  const failed = unavailable || query.isError

  const nextLimit = LIMIT_STEPS[stepIndex + 1]
  const canLoadMore = Boolean(nextLimit && data && data.length >= limit)

  const handleFilterChange = (next: string) => {
    setFilter(next as EventFilter)
    setStepIndex(0)
  }

  const badgeVariant = (code: string) =>
    FAULT_CODES.has(code)
      ? 'destructive'
      : NOTABLE_CODES.has(code)
        ? 'default'
        : 'secondary'

  return (
    <Card>
      <CardToolbar
        title="Recent activity"
        icon={ListOrdered}
        description={
          failed
            ? 'Unavailable'
            : filter === 'alerts'
              ? 'Faults and drawer-full warnings, newest first.'
              : filter === 'visits'
                ? 'Cat-detected visits, newest first.'
                : 'Raw events from the unit, newest first.'
        }
        actions={
          <Tabs value={filter} onValueChange={handleFilterChange}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="visits">Visits</TabsTrigger>
              <TabsTrigger value="alerts">Alerts</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
      <CardContent>
        {failed ? (
          <WidgetError
            what="recent activity"
            onRetry={unavailable ? onRetry : () => query.refetch()}
            height="h-[180px]"
          />
        ) : loading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : !data || data.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            {filter === 'alerts'
              ? 'No faults or drawer-full alerts recorded.'
              : filter === 'visits'
                ? 'No visits recorded yet.'
                : 'No events recorded yet.'}
          </p>
        ) : (
          <div className={isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
            <div className="max-h-[420px] overflow-auto">
              <Table>
                {/* z-10 keeps the sticky header above rows whose CSS transform
                    entrance animation creates a stacking context. */}
                <TableHeader className="bg-card sticky top-0 z-10">
                  <TableRow>
                    <TableHead className="hidden sm:table-cell">When</TableHead>
                    <TableHead>Event</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">
                      Code
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.map((event, idx) => {
                    const Icon = iconForAction(event.actionCode)
                    const variant = badgeVariant(event.actionCode)
                    return (
                      // Value is part of the identity now: the same code can
                      // legitimately repeat at one timestamp with different values.
                      <TableRow
                        key={`${event.occurredAt}-${event.actionCode}-${event.actionValue ?? ''}`}
                        className="lt-row"
                        style={{ animationDelay: `${Math.min(idx, 11) * 45}ms` }}
                      >
                        {/* Tabular figures: this is a column of values that must
                            align vertically. Hidden on phones where the timestamp
                            stacks under the event label to avoid horizontal scroll. */}
                        <TableCell className="text-muted-foreground hidden tabular-nums whitespace-nowrap sm:table-cell">
                          {dateTime(event.occurredAt)}
                        </TableCell>
                        {/* Value folded in rather than given its own column:
                            half the events have none, so the column was mostly
                            em-dashes. */}
                        <TableCell className="font-medium whitespace-normal sm:whitespace-nowrap">
                          <div className="flex items-start justify-between gap-2 sm:items-center">
                            <span className="flex min-w-0 items-center gap-2">
                              <Icon
                                className="text-muted-foreground size-3.5 shrink-0"
                                aria-hidden
                              />
                              <span className="min-w-0">
                                {event.actionText ?? event.actionCode}
                                {event.actionValue !== null && (
                                  <span className="text-muted-foreground font-normal tabular-nums">
                                    {' · '}
                                    {event.actionValue}
                                    {event.actionUnit ? ` ${event.actionUnit}` : ''}
                                  </span>
                                )}
                              </span>
                            </span>
                            <Badge
                              variant={variant}
                              className="shrink-0 font-mono text-xs sm:hidden"
                            >
                              {event.actionCode}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground mt-0.5 pl-5.5 text-xs font-normal tabular-nums sm:hidden">
                            {dateTime(event.occurredAt)}
                          </p>
                        </TableCell>
                        <TableCell className="hidden text-right sm:table-cell">
                          <Badge
                            variant={variant}
                            className="font-mono text-xs"
                          >
                            {event.actionCode}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
            {canLoadMore && (
              <div className="mt-3 flex justify-center border-t pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setStepIndex((i) => i + 1)}
                  disabled={isFetching && isPlaceholderData}
                >
                  {isFetching && isPlaceholderData && (
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                  )}
                  Show more ({nextLimit} max)
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
