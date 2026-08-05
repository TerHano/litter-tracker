import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

interface Props {
  caption: string
  columns: string[]
  rows: (string | number)[][]
}

/**
 * Text equivalent of a chart, in a native <details> so it is reachable by
 * keyboard and screen reader without cluttering the default view.
 *
 * A chart that exists only as marks is unreadable to anyone who can't see it,
 * and unrecoverable when color fails. This is the fallback the marks lean on.
 */
export function ChartDataTable({ caption, columns, rows }: Props) {
  if (rows.length === 0) return null

  return (
    <details className="group mt-3">
      <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-ring cursor-pointer list-none rounded text-xs underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none">
        <span className="group-open:hidden">View as table</span>
        <span className="hidden group-open:inline">Hide table</span>
      </summary>
      <div className="mt-2 max-h-64 overflow-auto">
        <Table>
          <caption className="sr-only">{caption}</caption>
          <TableHeader className="bg-card sticky top-0">
            <TableRow>
              {columns.map((c, i) => (
                <TableHead key={c} className={i === 0 ? '' : 'text-right'}>
                  {c}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, ri) => (
              <TableRow key={ri}>
                {row.map((cell, ci) => (
                  <TableCell
                    key={ci}
                    className={
                      ci === 0
                        ? 'whitespace-nowrap'
                        : 'text-right tabular-nums whitespace-nowrap'
                    }
                  >
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </details>
  )
}
