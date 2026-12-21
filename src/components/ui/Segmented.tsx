'use client'
import { RadioGroup } from 'radix-ui'
import { cn } from '@/lib/cn'

/** A compact choice between a few options, for settings that change how the form below it behaves. */
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup.Root aria-label={label} value={value} onValueChange={v => onChange(v as T)} orientation="horizontal" className="inline-flex rounded-lg border border-border bg-card-hover/60 p-0.5 text-sm">
      {options.map(o => (
        <RadioGroup.Item
          key={o.value}
          value={o.value}
          className="rounded-md px-3 py-1.5 font-medium text-ink-3 transition-colors hover:text-ink data-[state=checked]:bg-card data-[state=checked]:text-ink data-[state=checked]:shadow-sm"
        >
          {o.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}
