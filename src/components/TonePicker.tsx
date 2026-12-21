'use client'
import { accentStyle, TONE_BRANDS, TONES, type Tone } from '@/lib/branding'
import { cn } from '@/lib/cn'

/** Choice of an invoice's tone, each option in its own accent. */
export function TonePicker({ value, onChange }: { value: Tone; onChange: (tone: Tone) => void }) {
  return (
    <div role="radiogroup" aria-label="Tone" className="grid grid-cols-2 gap-2">
      {TONES.map(tone => {
        const brand = TONE_BRANDS[tone]
        const selected = tone === value
        return (
          <button
            key={tone}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(tone)}
            style={accentStyle(tone)}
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
