'use client'
import { RadioGroup } from 'radix-ui'
import { accentStyle, TONE_BRANDS, TONES, type Tone } from '@/lib/branding'

/** Choice of an invoice's tone, each option in its own accent. */
export function TonePicker({ value, onChange }: { value: Tone; onChange: (tone: Tone) => void }) {
  return (
    <RadioGroup.Root aria-label="Tone" value={value} onValueChange={v => onChange(v as Tone)} className="grid grid-cols-2 gap-2">
      {TONES.map(tone => (
        <RadioGroup.Item
          key={tone}
          value={tone}
          style={accentStyle(tone)}
          className="group rounded-lg border border-border px-3 py-2 text-left transition-colors hover:bg-card-hover data-[state=checked]:border-accent data-[state=checked]:bg-accent-bg"
        >
          <span className="block text-sm font-semibold text-ink group-data-[state=checked]:text-accent-dark">{TONE_BRANDS[tone].pickerLabel}</span>
          <span className="block text-xs text-ink-2">{TONE_BRANDS[tone].pickerHint}</span>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  )
}
