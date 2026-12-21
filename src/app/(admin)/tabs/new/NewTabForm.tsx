'use client'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft } from 'lucide-react'
import { appendRows, blankRow, ItemsEditor, rowsFrom, rowsToItems, type ItemRow } from '@/components/items/ItemsEditor'
import { TonePicker } from '@/components/TonePicker'
import { attachesFiles, readsItems, receiptUseHint, ReceiptUsePicker, type ReceiptUse } from '@/components/receipts/ReceiptUsePicker'
import { ReceiptDropzone } from '@/components/receipts/ReceiptDropzone'
import { TabFields, type TabFieldValues } from '@/components/tabs/TabFields'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Segmented } from '@/components/ui/Segmented'
import { Notice } from '@/components/ui/Notice'
import { useAction } from '@/hooks/useAction'
import { useUploads } from '@/hooks/useUploads'
import { accentStyle, DEFAULT_TONE, isMemo, type Mode, type Tone } from '@/lib/branding'
import { createTab } from '../actions'

export function NewTabForm({ initialMode }: { initialMode: Mode }) {
  const [memo, setMemo] = useState(isMemo(initialMode))
  const [tone, setTone] = useState<Tone>(isMemo(initialMode) ? DEFAULT_TONE : initialMode)
  const mode: Mode = memo ? 'memo' : tone
  const [fields, setFields] = useState<TabFieldValues>({ title: '', recipientName: '', recipientEmail: '', notes: '' })
  const [rows, setRows] = useState<ItemRow[]>([blankRow()])
  const [receiptUse, setReceiptUse] = useState<ReceiptUse>('read-attach')
  const [warnings, setWarnings] = useState<string[]>([])
  const [create, pending] = useAction(createTab)

  const uploads = useUploads({
    parse: readsItems(receiptUse),
    onParsed: (parsed, upload) => {
      setRows(prev => appendRows(prev, rowsFrom(parsed.items, parsed.date)))
      setFields(f => ({ ...f, title: f.title || parsed.title }))
      if (parsed.warnings.length) setWarnings(prev => [...prev, ...parsed.warnings.map(w => `${upload.name}: ${w}`)])
    },
  })

  async function submit(finalize: boolean) {
    const items = rowsToItems(rows)
    if ('error' in items) return toast.error(items.error)
    await create({
      mode, ...fields, recipientEmail: memo ? '' : fields.recipientEmail,
      items: items.items, attachments: attachesFiles(receiptUse) ? uploads.ready : [], finalize,
    })
  }

  const busy = pending || uploads.busy
  return (
    <main style={accentStyle(mode)} className="mx-auto max-w-2xl px-4 py-8 md:py-12">
      <Button asChild variant="link" size="sm" className="mb-4 px-0"><Link href="/"><ArrowLeft />Dashboard</Link></Button>

      <Card className="animate-fade-in">
        <h1 className="mb-6 font-serif text-2xl font-bold text-accent">{memo ? 'New memo' : 'New invoice'}</h1>

        {/* No implicit submit: Enter in an item row must not email anyone. */}
        <form className="space-y-5" onSubmit={e => e.preventDefault()}>
          <Segmented
            label="Kind"
            options={[{ value: 'invoice', label: 'Invoice' }, { value: 'memo', label: 'Memo' }]}
            value={memo ? 'memo' : 'invoice'}
            onChange={kind => setMemo(kind === 'memo')}
          />
          {memo
            ? <Notice tone="accent">Memos are private: nobody is emailed and there&apos;s no pay link. You can turn one into an invoice later.</Notice>
            : <TonePicker value={tone} onChange={setTone} />}

          <TabFields memo={memo} values={fields} onChange={patch => setFields(f => ({ ...f, ...patch }))} />

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-ink-2">Receipts</h2>
              <ReceiptUsePicker options={['read-attach', 'read', 'attach']} value={receiptUse} onChange={setReceiptUse} />
            </div>
            <ReceiptDropzone
              uploads={uploads.uploads}
              onFiles={uploads.add}
              onRemove={uploads.remove}
              onRetry={uploads.retry}
              attach={attachesFiles(receiptUse)}
              label={readsItems(receiptUse) ? 'Add receipts to read' : 'Add receipts to attach'}
              hint={receiptUseHint(receiptUse, !memo)}
            />
            {warnings.length > 0 && <Notice tone="warning">{warnings.map(w => <p key={w}>{w}</p>)}</Notice>}
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-medium text-ink-2">Items</h2>
            <ItemsEditor rows={rows} onChange={setRows} />
          </section>

          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            {memo ? (
              <Button variant="primary" size="lg" className="flex-1" pending={pending} disabled={busy} onClick={() => submit(false)}>Save memo</Button>
            ) : (
              <>
                <Button size="lg" className="flex-1" pending={pending} disabled={busy} onClick={() => submit(false)}>Send &amp; keep open</Button>
                <Button variant="primary" size="lg" className="flex-1" pending={pending} disabled={busy} onClick={() => submit(true)}>Send final total</Button>
              </>
            )}
          </div>
          {uploads.busy && <p className="text-center text-xs text-ink-3">Waiting for receipts to finish…</p>}
        </form>
      </Card>
    </main>
  )
}
