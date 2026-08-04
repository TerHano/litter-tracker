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
import type { RobotEvent } from '@/lib/api'
import { dateTime } from '@/lib/format'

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
}

/** The table view. Also the accessible fallback for the charts above -- every
 *  event is readable as text, not only as a mark. */
export function EventsTable({ data, loading }: Props) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent activity</CardTitle>
        <CardDescription>
          Raw events from the unit, newest first.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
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
                {data.map((event) => (
                  <TableRow key={`${event.occurredAt}-${event.actionCode}`}>
                    {/* Tabular figures: this is a column of values that must
                        align vertically. */}
                    <TableCell className="text-muted-foreground tabular-nums whitespace-nowrap">
                      {dateTime(event.occurredAt)}
                    </TableCell>
                    <TableCell className="font-medium">
                      {event.actionText ?? event.actionCode}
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
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
