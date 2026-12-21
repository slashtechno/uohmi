import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/cn'

const notice = cva('rounded-lg p-3 text-sm', {
  variants: {
    tone: {
      error: 'bg-s-confirm-bg text-s-confirm-text',
      warning: 'bg-s-closed-bg text-s-closed-text',
      info: 'bg-s-open-bg text-s-open-text',
      accent: 'bg-accent-bg text-accent-dark',
    },
  },
  defaultVariants: { tone: 'info' },
})

export function Notice({ tone, className, children }: VariantProps<typeof notice> & { className?: string; children: React.ReactNode }) {
  if (!children) return null
  return <div role={tone === 'error' ? 'alert' : undefined} className={cn(notice({ tone }), className)}>{children}</div>
}

/** The tab's free-text note, quoted. */
export function NoteQuote({ children }: { children?: string }) {
  if (!children) return null
  return <Notice tone="accent" className="italic">&ldquo;{children}&rdquo;</Notice>
}
