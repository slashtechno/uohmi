import { Fragment } from 'react'
import { accentStyle, TONE_BRANDS, WORDMARK } from '@/lib/branding'
import { cn } from '@/lib/cn'

/** "uohmi / onmi", each tone in its own accent. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <h1 className={cn('font-serif font-bold', className)}>
      {WORDMARK.map((tone, i) => (
        <Fragment key={tone}>
          {i > 0 && <span className="text-ink-3"> / </span>}
          <span style={accentStyle(tone)} className="text-accent">{TONE_BRANDS[tone].name}</span>
        </Fragment>
      ))}
    </h1>
  )
}
