'use client'
import { useState } from 'react'
import { Check, Pencil, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { Input, MoneyInput } from '@/components/ui/Field'
import { useAction } from '@/hooks/useAction'
import type { Item } from '@/lib/db'
import { centsToInput, formatDay, formatMoney, parseMoney } from '@/lib/format'
import { deleteItem, updateItem } from '../actions'
import { AddExpense } from './AddExpense'

export function ItemsCard({ tabId, items, canAdd, canEdit, canNotify, recipientName }: {
  tabId: string
  items: Item[]
  canAdd: boolean
  canEdit: boolean
  /** Whether adding items can email the payer (open invoices). */
  canNotify: boolean
  recipientName?: string
}) {
  return (
    <Card>
      <CardHeader title="Items" count={items.length} />
      {items.length === 0 && <p className="text-sm text-ink-3">No items yet.</p>}
      <ul className="divide-y divide-border">
        {items.map(item => <ItemRow key={item.id} tabId={tabId} item={item} canEdit={canEdit} />)}
      </ul>
      {canAdd && <AddExpense tabId={tabId} canNotify={canNotify} recipientName={recipientName} />}
      {canAdd && !canEdit && items.length > 0 && <p className="mt-3 text-xs text-ink-3">Items can&apos;t be changed after a payment, so the total they paid against stays put.</p>}
    </Card>
  )
}

function ItemRow({ tabId, item, canEdit }: { tabId: string; item: Item; canEdit: boolean }) {
  const [editing, setEditing] = useState(false)
  const [description, setDescription] = useState(item.description)
  const [amount, setAmount] = useState(centsToInput(item.amountCents))
  const [save, saving] = useAction(updateItem)
  const [remove, removing] = useAction(deleteItem)

  if (editing) {
    const submit = async () => {
      const amountCents = parseMoney(amount)
      if ((await save(tabId, item.id, { description, amountCents: amountCents ?? 0 })).ok) setEditing(false)
    }
    return (
      <li className="flex items-center gap-2 py-2">
        <Input aria-label="Description" value={description} onChange={e => setDescription(e.target.value)} className="flex-1" autoFocus onKeyDown={e => e.key === 'Enter' && submit()} />
        <div className="w-28 shrink-0"><MoneyInput aria-label="Amount" value={amount} onChange={e => setAmount(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} /></div>
        <Button variant="ghost" size="icon" aria-label="Save" pending={saving} onClick={submit}>{!saving && <Check />}</Button>
        <Button variant="ghost" size="icon" aria-label="Cancel" onClick={() => setEditing(false)}><X /></Button>
      </li>
    )
  }
  return (
    <li className="group flex items-center justify-between gap-3 py-2">
      <span className="text-ink">
        {item.description}
        {item.date && <span className="ml-2 text-xs text-ink-3">{formatDay(item.date)}</span>}
      </span>
      <span className="flex items-center gap-1">
        <span className="text-ink-2 tabular">{formatMoney(item.amountCents)}</span>
        {canEdit && (
          <span className="flex md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:group-focus-within:opacity-100">
            <Button variant="ghost" size="icon" aria-label={`Edit ${item.description}`} onClick={() => setEditing(true)}><Pencil /></Button>
            <Button variant="ghost" size="icon" aria-label={`Remove ${item.description}`} pending={removing} onClick={() => remove(tabId, item.id)}>{!removing && <Trash2 />}</Button>
          </span>
        )}
      </span>
    </li>
  )
}
