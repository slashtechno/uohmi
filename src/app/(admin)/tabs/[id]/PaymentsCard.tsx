'use client'
import { useState } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { ConfirmAction, FormDialog } from '@/components/ui/Dialog'
import { Field, Input, MoneyInput, Select } from '@/components/ui/Field'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { useAction } from '@/hooks/useAction'
import { PAYMENT_METHOD_LABELS as METHOD_LABELS, PAYMENT_METHODS, type Payment, type PaymentMethod } from '@/lib/db/schema'
import { centsToInput, formatDate, formatMoney, parseMoney } from '@/lib/format'
import { confirmPayment, recordPayment, rejectPayment } from '../actions'

export function PaymentsCard({ tabId, payments, balance, canRecord }: { tabId: string; payments: Payment[]; balance: number; canRecord: boolean }) {
  return (
    <Card>
      <CardHeader
        title="Payments"
        count={payments.length}
        action={canRecord && (
          <FormDialog trigger={<Button size="sm"><Plus />Record payment</Button>} title="Record a payment" description="For money you've received yourself, like cash. It counts right away.">
            {close => <RecordPaymentForm tabId={tabId} balance={balance} onDone={close} />}
          </FormDialog>
        )}
      />
      {payments.length === 0 && <p className="text-sm text-ink-3">No payments yet.</p>}
      <ul className="space-y-3">
        {payments.map(p => (
          <li key={p.id} className="rounded-lg border border-border p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium text-ink tabular">{formatMoney(p.amountCents)}</p>
                <p className="text-sm text-ink-2">{METHOD_LABELS[p.method]} · {formatDate(p.createdAt)}</p>
              </div>
              <StatusBadge tone={p.confirmed ? 'paid' : 'confirm'} label={p.confirmed ? 'Confirmed' : 'Pending'} />
            </div>
            {p.senderNote && <p className="mt-2 text-sm italic text-ink-2">&ldquo;{p.senderNote}&rdquo;</p>}
            {!p.confirmed && (
              <div className="mt-3 flex gap-2">
                <ConfirmAction
                  trigger={<Button variant="success" size="sm" className="flex-1"><Check />Confirm</Button>}
                  title="Confirm payment"
                  description={`Mark this ${METHOD_LABELS[p.method].toLowerCase()} payment of ${formatMoney(p.amountCents)} as received?`}
                  confirmLabel="Confirm"
                  action={() => confirmPayment(tabId, p.id)}
                />
                <ConfirmAction
                  trigger={<Button variant="danger" size="sm"><X />Not received</Button>}
                  title="Remove payment"
                  description={`Remove this ${formatMoney(p.amountCents)} claim? Use this when the money never arrived.`}
                  confirmLabel="Remove"
                  danger
                  action={() => rejectPayment(tabId, p.id)}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function RecordPaymentForm({ tabId, balance, onDone }: { tabId: string; balance: number; onDone: () => void }) {
  const [amount, setAmount] = useState(balance > 0 ? centsToInput(balance) : '')
  const [method, setMethod] = useState<PaymentMethod>('CASH')
  const [note, setNote] = useState('')
  const [record, pending] = useAction(recordPayment)
  return (
    <form
      className="space-y-4"
      onSubmit={async e => {
        e.preventDefault()
        if ((await record(tabId, { amountCents: parseMoney(amount) ?? 0, method, note })).ok) onDone()
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount">{id => <MoneyInput id={id} value={amount} onChange={e => setAmount(e.target.value)} autoFocus />}</Field>
        <Field label="Method">
          {id => (
            <Select id={id} value={method} onChange={e => setMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map(m => <option key={m} value={m}>{METHOD_LABELS[m]}</option>)}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Note (optional)">{id => <Input id={id} value={note} onChange={e => setNote(e.target.value)} maxLength={500} />}</Field>
      <Button type="submit" variant="primary" className="w-full" pending={pending}>Record payment</Button>
    </form>
  )
}
