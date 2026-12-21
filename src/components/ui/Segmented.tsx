import { cn } from '@/lib/cn'

/** A small either/or control, for choices that change how a form below it behaves. */
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-border bg-card-hover/60 p-0.5 text-xs">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn('rounded-md px-2.5 py-1 font-medium transition-colors', o.value === value ? 'bg-card text-ink shadow-sm' : 'text-ink-3 hover:text-ink')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
