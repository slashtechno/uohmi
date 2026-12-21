'use client'
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { appendRows, ItemsEditor, rowsFrom, rowsToItems, type ItemRow } from '@/components/items/ItemsEditor'
import { attachesFiles, receiptUseHint, ReceiptUsePicker, type ReceiptUse } from '@/components/receipts/ReceiptUsePicker'
import { ReceiptDropzone } from '@/components/receipts/ReceiptDropzone'
import { Button } from '@/components/ui/Button'
import { MoneyInput, Input } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { useAction } from '@/hooks/useAction'
import { useUploads } from '@/hooks/useUploads'
import { parseMoney, plural } from '@/lib/format'
import { addItems, attachFiles } from '../actions'

/** One item typed in, or items read from receipts and reviewed before they're added. */
export function AddExpense({ tabId, canNotify, recipientName }: { tabId: string; canNotify: boolean; recipientName?: string }) {
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [notify, setNotify] = useState(true)
  const [review, setReview] = useState<ItemRow[]>([])
  const [receiptUse, setReceiptUse] = useState<ReceiptUse>('read-attach')
  const [warnings, setWarnings] = useState<string[]>([])
  const [add, adding] = useAction(addItems)
  const [attach, attaching] = useAction(attachFiles)
  const uploads = useUploads({
    parse: true,
    onParsed: (parsed, upload) => {
      setReview(prev => appendRows(prev, rowsFrom(parsed.items, parsed.date)))
      if (parsed.warnings.length) setWarnings(prev => [...prev, ...parsed.warnings.map(w => `${upload.name}: ${w}`)])
    },
  })

  async function addOne(e: React.FormEvent) {
    e.preventDefault()
    const amountCents = parseMoney(amount)
    if (!description.trim() || !amountCents) return toast.error('Add a description and an amount.')
    if ((await add(tabId, [{ description, amountCents }], canNotify && notify)).ok) {
      setDescription('')
      setAmount('')
    }
  }

  async function importReviewed() {
    const parsed = rowsToItems(review)
    if ('error' in parsed) return toast.error(parsed.error)
    if (parsed.items.length > 0 && !(await add(tabId, parsed.items, canNotify && notify)).ok) return
    // The items are in now, so clear the review either way: trying again must not add them twice.
    const files = attachesFiles(receiptUse) ? uploads.ready : []
    discard()
    if (files.length > 0) await attach(tabId, files)
  }

  function discard() {
    setReview([])
    setWarnings([])
    uploads.reset()
  }

  const reviewing = uploads.uploads.length > 0
  const reviewed = rowsToItems(review)
  const reviewCount = 'items' in reviewed ? reviewed.items.length : review.length
  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <h3 className="text-sm font-medium text-ink-2">Add expense</h3>
      <form onSubmit={addOne} className="flex gap-2">
        <Input aria-label="Description" value={description} onChange={e => setDescription(e.target.value)} placeholder="What was this for?" className="flex-1" />
        <div className="w-32 shrink-0"><MoneyInput aria-label="Amount" value={amount} onValueChange={setAmount} allowNegative /></div>
        <Button type="submit" variant="primary" pending={adding && !reviewing} aria-label="Add item"><Plus /></Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-ink-2">Or read items from receipts</span>
        <ReceiptUsePicker options={['read-attach', 'read']} value={receiptUse} onChange={setReceiptUse} />
      </div>
      <ReceiptDropzone
        uploads={uploads.uploads} onFiles={uploads.add} onRemove={uploads.remove} onRetry={uploads.retry}
        attach={attachesFiles(receiptUse)} label="Add receipts to read" hint={receiptUseHint(receiptUse, !!recipientName)}
      />

      {reviewing && (
        <div className="space-y-3 rounded-lg border border-border p-3">
          <p className="text-xs text-ink-2">Check what was read, then add it.</p>
          {warnings.length > 0 && <Notice tone="warning">{warnings.map(w => <p key={w}>{w}</p>)}</Notice>}
          {review.length > 0 && <ItemsEditor rows={review} onChange={setReview} />}
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={discard} disabled={adding || attaching}>Discard</Button>
            <Button size="sm" variant="primary" onClick={importReviewed} disabled={uploads.busy || (review.length === 0 && !attachesFiles(receiptUse))} pending={adding || attaching}>
              {review.length > 0 ? `Add ${plural(reviewCount, 'item')}` : 'Attach receipts'}
            </Button>
          </div>
        </div>
      )}

      {canNotify && recipientName && (
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} className="accent-[var(--accent)]" />
          <span>Email {recipientName} about new items</span>
        </label>
      )}
    </div>
  )
}
