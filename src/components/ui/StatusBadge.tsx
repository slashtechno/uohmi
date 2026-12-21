import { cn } from '@/lib/cn'
import type { BadgeTone } from '@/lib/tab-rules'

const TONES: Record<BadgeTone, string> = {
  open: 'bg-s-open-bg text-s-open-text',
  closed: 'bg-s-closed-bg text-s-closed-text',
  paid: 'bg-s-paid-bg text-s-paid-text',
  forgiven: 'bg-s-forgiven-bg text-s-forgiven-text',
  confirm: 'bg-s-confirm-bg text-s-confirm-text',
  memo: 'bg-s-memo-bg text-s-memo-text',
}

export function StatusBadge({ tone, label, className }: { tone: BadgeTone; label: string; className?: string }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium', TONES[tone], className)}>{label}</span>
}
