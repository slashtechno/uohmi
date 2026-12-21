import { cn } from '@/lib/cn'

/** What dropped receipts are for: items read out of them, the files kept on the tab, or both. */
export type ReceiptUse = 'read-attach' | 'read' | 'attach'

const LABELS: Record<ReceiptUse, string> = { 'read-attach': 'Read & attach', read: 'Just read', attach: 'Just attach' }

export const readsItems = (use: ReceiptUse) => use !== 'attach'
export const attachesFiles = (use: ReceiptUse) => use !== 'read'

export function ReceiptUsePicker({ options, value, onChange }: { options: readonly ReceiptUse[]; value: ReceiptUse; onChange: (use: ReceiptUse) => void }) {
  return (
    <div role="radiogroup" aria-label="What to do with receipts" className="inline-flex rounded-lg border border-border bg-card-hover/60 p-0.5 text-xs">
      {options.map(use => (
        <button
          key={use}
          type="button"
          role="radio"
          aria-checked={use === value}
          onClick={() => onChange(use)}
          className={cn('rounded-md px-2.5 py-1 font-medium transition-colors', use === value ? 'bg-card text-ink shadow-sm' : 'text-ink-3 hover:text-ink')}
        >
          {LABELS[use]}
        </button>
      ))}
    </div>
  )
}

/** Shown under the picker, so it's clear who sees what. */
export function receiptUseHint(use: ReceiptUse, payerSees: boolean): string {
  if (use === 'read') return 'Items are added; the files aren’t kept.'
  return payerSees ? 'Attached files are visible to the payer.' : 'Files are kept on the tab.'
}
