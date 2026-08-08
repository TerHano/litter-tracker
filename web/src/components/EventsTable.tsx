import { ListOrdered } from 'lucide-react'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { WidgetError } from '@/components/WidgetError'
import type { RobotEvent } from '@/lib/api'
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

interface Props {
  data: RobotEvent[] | undefined
  loading: boolean
  isError?: boolean
  onRetry?: () => void
}

/** The table view. Also the accessible fallback for the charts above -- every
 *  event is readable as text, not only as a mark. */
export function EventsTable({ data, loading, isError, onRetry }: Props) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ListOrdered className="text-muted-foreground size-4" aria-hidden />Recent activity</CardTitle>
        <CardDescription>
          Raw events from the unit, newest first.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isError ? (
          <WidgetError what="recent activity" onRetry={onRetry} height="h-[180px]" />
        ) : loading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : !data || data.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">
            No events recorded yet.
          </p>
        ) : (
          <div className="max-h-[420px] overflow-auto">
            <Table>
              <TableHeader className="bg-card sticky top-0">
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Event</TableHead>
                  <TableHead className="text-right">Code</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((event, idx) => {
                  const Icon = iconForAction(event.actionCode)
                  return (
                  // Value is part of the identity now: the same code can
                  // legitimately repeat at one timestamp with different values.
                  <TableRow
                    key={`${event.occurredAt}-${event.actionCode}-${event.actionValue ?? ''}`}
                  
                    className="lt-row"
                    style={{ animationDelay: `${Math.min(idx, 11) * 45}ms` }}
                  >
                    {/* Tabular figures: this is a column of values that must
                        align vertically. */}
                    <TableCell className="text-muted-foreground tabular-nums whitespace-nowrap">
                      {dateTime(event.occurredAt)}
                    </TableCell>
                    {/* Value folded in rather than given its own column:
                        half the events have none, so the column was mostly
                        em-dashes. */}
                    <TableCell className="font-medium">
                      <span className="flex items-center gap-2">
                        <Icon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
                        {event.actionText ?? event.actionCode}
                      {event.actionValue !== null && (
                        <span className="text-muted-foreground font-normal tabular-nums">
                          {' · '}
                          {event.actionValue}
                          {event.actionUnit ? ` ${event.actionUnit}` : ''}
                        </span>
                      )}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge
                        variant={
                          FAULT_CODES.has(event.actionCode)
                            ? 'destructive'
                            : NOTABLE_CODES.has(event.actionCode)
                              ? 'default'
                              : 'secondary'
                        }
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
        )}
      </CardContent>
    </Card>
  )
}
