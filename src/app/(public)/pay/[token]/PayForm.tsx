'use client'
import { useState } from 'react'
import { Banknote, CreditCard, Send } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input, MoneyInput } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { useAction } from '@/hooks/useAction'
import { cn } from '@/lib/cn'
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod } from '@/lib/db/schema'
import { centsToInput, parseMoney } from '@/lib/format'
import { claimPayment } from './actions'

const ICONS: Record<PaymentMethod, React.ReactNode> = { CASH: <Banknote />, ZELLE: <Send />, OTHER: <CreditCard /> }

export function PayForm({ token, balance }: { token: string; balance: number }) {
  const [method, setMethod] = useState<PaymentMethod>()
  const [amount, setAmount] = useState(centsToInput(balance))
  const [note, setNote] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [claim, pending] = useAction(claimPayment)

  if (submitted) {
    return (
      <Card className="animate-fade-in p-6 text-center">
        <p className="mb-4 text-4xl">💸</p>
        <h2 className="mb-2 font-serif text-xl font-bold text-ink">Payment noted</h2>
        <p className="text-ink-2">Thanks! It&apos;ll show as paid once it&apos;s confirmed.</p>
      </Card>
    )
  }

  return (
    <Card className="animate-fade-in">
      <h2 className="mb-4 text-lg font-medium text-ink">Paid already? Let me know</h2>
      <form
        className="space-y-4"
        onSubmit={async e => {
          e.preventDefault()
          if (!method) return
          const result = await claim({ token, amountCents: parseMoney(amount) ?? 0, method, note })
          if (result.ok) setSubmitted(true)
        }}
      >
        <div role="radiogroup" aria-label="How did you pay?" className="grid grid-cols-3 gap-2">
          {PAYMENT_METHODS.map(m => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={method === m}
              onClick={() => setMethod(m)}
              className={cn(
                'flex flex-col items-center gap-1 rounded-lg border px-3 py-3 text-sm font-medium transition-colors [&_svg]:size-5',
                method === m ? 'border-accent bg-accent-bg text-accent-dark' : 'border-border text-ink-2 hover:border-accent',
              )}
            >
              {ICONS[m]}{PAYMENT_METHOD_LABELS[m]}
            </button>
          ))}
        </div>

        {method && (
          <div className="animate-fade-in space-y-4">
            {method === 'CASH' && <Notice tone="info">Classic. Untraceable. We like it.</Notice>}
            <Field label="Amount">{id => <MoneyInput id={id} value={amount} onChange={e => setAmount(e.target.value)} />}</Field>
            <Field label="Note (optional)">{id => <Input id={id} value={note} onChange={e => setNote(e.target.value)} placeholder="A brief, apologetic note…" maxLength={500} />}</Field>
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!method} pending={pending}>
          {method === 'CASH' ? 'I paid in cash' : 'I sent it'}
        </Button>
      </form>
    </Card>
  )
}
