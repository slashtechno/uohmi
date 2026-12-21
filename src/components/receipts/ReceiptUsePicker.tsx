import { Segmented } from '@/components/ui/Segmented'

/** What dropped receipts are for: items read out of them, the files kept on the tab, or both. */
export type ReceiptUse = 'read-attach' | 'read' | 'attach'

const LABELS: Record<ReceiptUse, string> = { 'read-attach': 'Read & attach', read: 'Just read', attach: 'Just attach' }

export const readsItems = (use: ReceiptUse) => use !== 'attach'
export const attachesFiles = (use: ReceiptUse) => use !== 'read'

export function ReceiptUsePicker({ options, value, onChange }: { options: readonly ReceiptUse[]; value: ReceiptUse; onChange: (use: ReceiptUse) => void }) {
  return <Segmented label="What to do with receipts" options={options.map(use => ({ value: use, label: LABELS[use] }))} value={value} onChange={onChange} />
}

/** Shown under the picker, so it's clear who sees what. */
export function receiptUseHint(use: ReceiptUse, payerSees: boolean): string {
  if (use === 'read') return 'Items are added; the files aren’t kept.'
  return payerSees ? 'Attached files are visible to the payer.' : 'Files are kept on the tab.'
}
