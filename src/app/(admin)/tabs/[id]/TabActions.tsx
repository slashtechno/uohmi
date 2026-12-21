'use client'
import { useState } from 'react'
import { Bell, GitMerge, HeartHandshake, Lock, Send, Trash2, Undo2 } from 'lucide-react'
import { ModePicker } from '@/components/ModePicker'
import { Button } from '@/components/ui/Button'
import { ConfirmAction, FormDialog } from '@/components/ui/Dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { useAction } from '@/hooks/useAction'
import { DEFAULT_TONE, isMemo, TONES, type Mode, type Tone } from '@/lib/branding'
import type { TabStatus } from '@/lib/db'
import type { Capabilities } from '@/lib/tab-rules'
import { closeTab, convertToInvoice, deleteTab, forgive, mergeInto, reopenTab, sendReminder } from '../actions'

type TabInfo = { id: string; mode: Mode; status: TabStatus; label: string; title?: string; notes?: string; recipientName?: string; recipientEmail?: string }

export function TabActions({ tab, can, mergeTargets }: { tab: TabInfo; can: Capabilities; mergeTargets: { id: string; label: string }[] }) {
  const memo = isMemo(tab.mode)
  const live = tab.status === 'OPEN' || tab.status === 'CLOSED'
  const who = tab.recipientName ?? 'they'

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap [&>*]:flex-1">
        {can.convertToInvoice && (
          <FormDialog trigger={<Button variant="primary" size="lg"><Send />Send as invoice</Button>} title="Send as invoice" description="They get an email with the items and a link to pay.">
            {close => <ConvertForm tab={tab} onDone={close} />}
          </FormDialog>
        )}
        {can.close && !memo && (
          <ConfirmAction
            trigger={<Button variant="primary" size="lg"><Lock />Close &amp; send total</Button>}
            title="Close tab & send the total"
            description={`No more items after this. ${who} gets the final total and can pay through the link.`}
            confirmLabel="Close & send"
            action={() => closeTab(tab.id)}
          />
        )}
        {can.close && memo && (
          <ConfirmAction
            trigger={<Button size="lg"><Lock />Close memo</Button>}
            title="Close memo"
            description="Stop adding items. You can reopen it later."
            confirmLabel="Close"
            action={() => closeTab(tab.id)}
          />
        )}
        {can.reopen && <ConfirmAction trigger={<Button size="lg"><Undo2 />Reopen</Button>} title="Reopen memo" description="Start adding items again." confirmLabel="Reopen" action={() => reopenTab(tab.id)} />}
        {can.remind && (
          <ConfirmAction
            trigger={<Button size="lg"><Bell />Send reminder</Button>}
            title="Send reminder"
            description={`Email ${tab.recipientEmail} a reminder with the current balance?`}
            confirmLabel="Send reminder"
            action={() => sendReminder(tab.id)}
          />
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {mergeTargets.length > 0 && (
          <FormDialog trigger={<Button variant="ghost" size="sm"><GitMerge />Merge into…</Button>} title="Merge into another tab" description="Items, payments and receipts move to the tab you pick, then this one is deleted.">
            {close => <MergeForm tabId={tab.id} targets={mergeTargets} onDone={close} />}
          </FormDialog>
        )}
        {can.forgive && (
          <ConfirmAction
            trigger={<Button variant="ghost" size="sm"><HeartHandshake />{memo ? 'Write off' : 'Forgive'}</Button>}
            title={memo ? 'Write off' : 'Forgive invoice'}
            description={`Let go of what ${who} still owes? This can't be undone.`}
            confirmLabel={memo ? 'Write off' : 'Forgive'}
            action={() => forgive(tab.id)}
          />
        )}
        <ConfirmAction
          trigger={<Button variant="ghost" size="sm" className="text-s-confirm-text"><Trash2 />Delete</Button>}
          title={`Delete ${memo ? 'memo' : 'invoice'}`}
          description={`Delete "${tab.label}" with its items, payments and receipts? ${!memo && live ? `${who} will be emailed that it's cancelled. ` : ''}This can't be undone.`}
          confirmLabel="Delete"
          danger
          action={() => deleteTab(tab.id)}
        />
      </div>
    </div>
  )
}

function ConvertForm({ tab, onDone }: { tab: TabInfo; onDone: () => void }) {
  const [tone, setTone] = useState<Tone>(DEFAULT_TONE)
  const [recipientName, setName] = useState(tab.recipientName ?? '')
  const [recipientEmail, setEmail] = useState(tab.recipientEmail ?? '')
  // A memo's title and note were private; they're shown here because sending makes them visible.
  const [title, setTitle] = useState(tab.title ?? '')
  const [notes, setNotes] = useState(tab.notes ?? '')
  const [convert, pending] = useAction(convertToInvoice)
  const send = async (finalize: boolean) => {
    if ((await convert(tab.id, { tone, recipientName, recipientEmail, title, notes, finalize })).ok) onDone()
  }
  return (
    // Enter must not send an email; only the buttons do.
    <form className="space-y-4" onSubmit={e => e.preventDefault()}>
      <ModePicker modes={TONES} value={tone} onChange={setTone} />
      <Field label="Name">{id => <Input id={id} value={recipientName} onChange={e => setName(e.target.value)} required autoFocus />}</Field>
      <Field label="Email">{id => <Input id={id} type="email" value={recipientEmail} onChange={e => setEmail(e.target.value)} required />}</Field>
      <Field label="Title" hint="They'll see this.">{id => <Input id={id} value={title} onChange={e => setTitle(e.target.value)} maxLength={120} />}</Field>
      <Field label="Note (optional)" hint="They'll see this too. Edit out anything that was just for you.">{id => <Textarea id={id} value={notes} onChange={e => setNotes(e.target.value)} rows={2} maxLength={1000} />}</Field>
      <div className="flex gap-2">
        <Button type="button" className="flex-1" pending={pending} onClick={() => send(false)}>Send &amp; keep open</Button>
        <Button variant="primary" className="flex-1" pending={pending} onClick={() => send(true)}>Send final total</Button>
      </div>
    </form>
  )
}

function MergeForm({ tabId, targets, onDone }: { tabId: string; targets: { id: string; label: string }[]; onDone: () => void }) {
  const [target, setTarget] = useState(targets[0].id)
  const [merge, pending] = useAction(mergeInto)
  return (
    <form className="space-y-4" onSubmit={async e => { e.preventDefault(); if ((await merge(tabId, target)).ok) onDone() }}>
      <Field label="Merge into">
        {id => <Select id={id} value={target} onChange={e => setTarget(e.target.value)}>{targets.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</Select>}
      </Field>
      <Button type="submit" variant="primary" className="w-full" pending={pending}>Merge</Button>
    </form>
  )
}
