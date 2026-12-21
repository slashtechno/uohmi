import { useId } from 'react'
import { cn } from '@/lib/cn'

const control = 'w-full rounded-lg border border-border bg-card px-3 py-2 text-ink placeholder:text-ink-3 transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-bg disabled:opacity-60'

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input className={cn(control, 'h-10', className)} {...props} />
}

type MoneyInputProps = Omit<React.ComponentProps<'input'>, 'type' | 'value' | 'onChange'> & {
  value: string
  onValueChange: (value: string) => void
  /** Adds a ± button: phone decimal keypads have no minus key, and credits are negative. */
  allowNegative?: boolean
}

/** A text input for dollar amounts: a decimal keypad on phones, parsed with parseMoney. */
export function MoneyInput({ className, value, onValueChange, allowNegative, ...props }: MoneyInputProps) {
  const negative = value.trim().startsWith('-')
  return (
    <div className="relative">
      {allowNegative && (
        <button
          type="button"
          onClick={() => onValueChange(negative ? value.trim().slice(1) : `-${value.trim()}`)}
          aria-label={negative ? 'Make it a charge' : 'Make it a credit'}
          aria-pressed={negative}
          className={cn('absolute inset-y-1 left-1 w-6 rounded text-sm hover:bg-card-hover', negative ? 'font-bold text-accent' : 'text-ink-3')}
        >
          ±
        </button>
      )}
      <span className={cn('pointer-events-none absolute inset-y-0 flex items-center text-ink-3', allowNegative ? 'left-8' : 'left-3')}>$</span>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        value={value}
        onChange={e => onValueChange(e.target.value)}
        className={cn(control, 'h-10 text-right tabular', allowNegative ? 'pl-11' : 'pl-6', className)}
        {...props}
      />
    </div>
  )
}

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea className={cn(control, 'min-h-16 resize-y', className)} rows={2} {...props} />
}

export function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return <select className={cn(control, 'h-10', className)} {...props} />
}

/** Label + control + hint. The control gets an id unless it has one. */
export function Field({ label, hint, className, children }: {
  label: React.ReactNode
  hint?: React.ReactNode
  className?: string
  children: (id: string) => React.ReactNode
}) {
  const id = useId()
  return (
    <div className={cn('space-y-1', className)}>
      <label htmlFor={id} className="block text-sm font-medium text-ink-2">{label}</label>
      {children(id)}
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  )
}
