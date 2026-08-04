import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export interface RangeOption {
  value: string
  label: string
}

interface Props {
  value: string
  onChange: (value: string) => void
  options: RangeOption[]
  label: string
}

/**
 * Per-widget range control. Each chart owns its own window rather than sharing
 * a page-level one, because the useful range differs by chart -- a visit
 * history wants weeks, an hour-of-day histogram wants as much data as possible.
 */
export function ChartRangeSelect({ value, onChange, options, label }: Props) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" className="w-[150px]" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
