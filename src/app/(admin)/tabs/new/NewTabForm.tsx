'use client'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft } from 'lucide-react'
import { appendRows, blankRow, ItemsEditor, rowsFrom, rowsToItems, type ItemRow } from '@/components/items/ItemsEditor'
import { ModePicker } from '@/components/ModePicker'
import { AttachToggle } from '@/components/receipts/AttachToggle'
import { ReceiptDropzone } from '@/components/receipts/ReceiptDropzone'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { useAction } from '@/hooks/useAction'
import { useUploads } from '@/hooks/useUploads'
import { accentStyle, isMemo, MODES, type Mode } from '@/lib/branding'
import { createTab } from '../actions'

export function NewTabForm({ initialMode }: { initialMode: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode)
  const [title, setTitle] = useState('')
  const [recipientName, setRecipientName] = useState('')
  const [recipientEmail, setRecipientEmail] = useState('')
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState<ItemRow[]>([blankRow()])
  const [readItems, setReadItems] = useState(true)
  const [attachFiles, setAttachFiles] = useState(true)
  const [warnings, setWarnings] = useState<string[]>([])
  const [create, pending] = useAction(createTab)
  const memo = isMemo(mode)

  const uploads = useUploads({
    parse: readItems,
    onParsed: (parsed, upload) => {
      setRows(prev => appendRows(prev, rowsFrom(parsed.items, parsed.date)))
      setTitle(prev => prev || parsed.title)
      if (parsed.warnings.length) setWarnings(prev => [...prev, ...parsed.warnings.map(w => `${upload.name}: ${w}`)])
    },
  })

  async function submit(finalize: boolean) {
    const items = rowsToItems(rows)
    if ('error' in items) return toast.error(items.error)
    await create({
      mode, title, notes, recipientName, recipientEmail: memo ? '' : recipientEmail,
      items: items.items, attachments: attachFiles ? uploads.ready : [], finalize,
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
          <ModePicker modes={MODES} value={mode} onChange={setMode} />
          {memo && <Notice tone="accent">Memos are private: nobody is emailed and there&apos;s no pay link. You can turn one into an invoice later.</Notice>}

          <Field label={memo ? 'Title' : 'Title (optional)'}>
            {id => <Input id={id} value={title} onChange={e => setTitle(e.target.value)} placeholder={memo ? 'Lake trip, office supplies…' : 'Dinner at Joe’s Pizza'} maxLength={120} />}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={memo ? 'Who’s it with? (optional)' : 'Who owes you?'}>
              {id => <Input id={id} value={recipientName} onChange={e => setRecipientName(e.target.value)} placeholder="Name" autoComplete="off" required={!memo} />}
            </Field>
            {!memo && (
              <Field label="Their email">
                {id => <Input id={id} type="email" value={recipientEmail} onChange={e => setRecipientEmail(e.target.value)} placeholder="friend@example.com" autoComplete="off" required />}
              </Field>
            )}
          </div>

          <Field label="Note (optional)" hint={memo ? undefined : 'Shown to them on the invoice.'}>
            {id => <Textarea id={id} value={notes} onChange={e => setNotes(e.target.value)} placeholder={memo ? 'Anything to remember…' : 'A gentle reminder…'} maxLength={1000} />}
          </Field>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-ink-2">Receipts</h2>
              <label className="flex items-center gap-2 text-xs text-ink-2">
                <input type="checkbox" checked={readItems} onChange={e => setReadItems(e.target.checked)} className="accent-[var(--accent)]" />
                Read items from receipts
              </label>
            </div>
            <ReceiptDropzone
              uploads={uploads.uploads}
              onFiles={uploads.add}
              onRemove={uploads.remove}
              label={!readItems ? 'Attach receipts' : attachFiles ? 'Add receipts to read and attach' : 'Add receipts to read'}
            />
            {readItems && <AttachToggle checked={attachFiles} onChange={setAttachFiles} payerSees={!memo} />}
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
