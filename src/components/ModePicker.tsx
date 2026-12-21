'use client'
import { accentStyle, isMemo, MEMO_BRAND, TONE_BRANDS, type Mode, type Tone } from '@/lib/branding'
import { cn } from '@/lib/cn'

/** Segmented choice of a tab's mode, each option in its own accent. */
export function ModePicker<M extends Mode>({ modes, value, onChange }: { modes: readonly M[]; value: M; onChange: (mode: M) => void }) {
  return (
    <div role="radiogroup" aria-label="Kind" className="grid gap-2" style={{ gridTemplateColumns: `repeat(${modes.length}, minmax(0, 1fr))` }}>
      {modes.map(mode => {
        const brand = isMemo(mode) ? MEMO_BRAND : TONE_BRANDS[mode as Tone]
        const selected = mode === value
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(mode)}
            style={accentStyle(mode)}
            className={cn(
              'rounded-lg border px-3 py-2 text-left transition-colors',
              selected ? 'border-accent bg-accent-bg' : 'border-border hover:bg-card-hover',
            )}
          >
            <span className={cn('block text-sm font-semibold', selected ? 'text-accent-dark' : 'text-ink')}>{brand.pickerLabel}</span>
            <span className="block text-xs text-ink-2">{brand.pickerHint}</span>
          </button>
        )
      })}
    </div>
  )
}
