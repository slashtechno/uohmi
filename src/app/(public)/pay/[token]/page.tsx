import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { after } from 'next/server'
import { AttachmentGallery } from '@/components/receipts/AttachmentGallery'
import { Card } from '@/components/ui/Card'
import { Notice, NoteQuote } from '@/components/ui/Notice'
import { accentStyle, APP, TONE_BRANDS, type Tone } from '@/lib/branding'
import { getTabByToken, getTabDetail, PAYMENT_METHOD_LABELS } from '@/lib/db'
import { formatDate, formatDay, formatMoney } from '@/lib/format'
import { pushAdmin } from '@/lib/notify'
import { Confetti } from './Confetti'
import { PayForm } from './PayForm'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: APP.name, robots: { index: false } }

export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const tab = await getTabByToken(token)
  const detail = tab && await getTabDetail(tab.id)
  if (!tab || !detail) notFound()

  after(() => pushAdmin.payPageOpened(tab))
  // getTabByToken never returns memos, so the mode is a tone.
  const brand = TONE_BRANDS[tab.mode as Tone]
  const { items, payments, attachments, total, paid, balance } = detail
  const pending = payments.filter(p => !p.confirmed)
  const files = attachments.map(a => ({ key: a.key, name: a.name, url: `/api/public/tabs/${token}/files/${a.key}` }))

  // A settled invoice stays readable as a record; only the ways to pay it go away.
  const paidOff = tab.status === 'PAID'
  const forgiven = tab.status === 'FORGIVEN'
  const settled = paidOff || forgiven
  const due = settled ? 0 : Math.max(0, balance)

  return (
    <main style={accentStyle(tab.mode)} className="mx-auto max-w-md space-y-6 px-4 py-8 md:py-12">
      {paidOff && <Confetti />}
      {settled && (
        <Card className="animate-fade-in p-6 text-center">
          <p className="mb-4 text-4xl">{paidOff ? '✅' : '🙏'}</p>
          <h2 className="mb-2 font-serif text-xl font-bold text-ink">{paidOff ? 'Already paid' : 'Nothing to pay'}</h2>
          <p className="text-ink-2">{paidOff ? brand.paidMessage : "This one's been forgiven. You're all clear."}</p>
          {tab.closedAt && <p className="mt-2 text-xs text-ink-3">{paidOff ? 'Paid' : 'Forgiven'} on {formatDate(tab.closedAt)}</p>}
        </Card>
      )}
      <Card className="animate-fade-in space-y-5">
        <div>
          <p className="font-serif text-2xl font-bold text-accent">{brand.name}</p>
          <p className="text-ink-2">{brand.payPageTagline}</p>
        </div>
        <h1 className="text-lg font-semibold text-ink">{tab.title || brand.untitled}</h1>

        <ul className="space-y-2">
          {items.map(item => (
            <li key={item.id} className="flex justify-between gap-3 text-sm">
              <span className="text-ink">
                {item.description}
                {item.date && <span className="ml-2 text-xs text-ink-3">{formatDay(item.date)}</span>}
              </span>
              <span className="text-ink-2 tabular">{formatMoney(item.amountCents)}</span>
            </li>
          ))}
        </ul>

        <dl className="space-y-2 border-t border-border pt-3 tabular">
          {(paid > 0 || forgiven) && (
            <div className="flex justify-between text-sm text-ink-2"><dt>Total</dt><dd>{formatMoney(total)}</dd></div>
          )}
          {paid > 0 && (
            <div className="flex justify-between text-sm"><dt className="text-ink-2">Already paid</dt><dd className="text-s-paid-text">−{formatMoney(paid)}</dd></div>
          )}
          {forgiven && balance > 0 && (
            <div className="flex justify-between text-sm"><dt className="text-ink-2">Forgiven</dt><dd className="text-s-paid-text">−{formatMoney(balance)}</dd></div>
          )}
          <div className="flex items-center justify-between rounded-lg bg-accent-bg px-3 py-2">
            <dt className="font-medium text-ink">Balance due</dt>
            <dd className={`text-2xl font-bold ${settled ? 'text-s-paid-text' : 'text-s-confirm-text'}`}>{formatMoney(due)}</dd>
          </div>
        </dl>

        <NoteQuote>{tab.notes}</NoteQuote>
        {tab.status === 'OPEN' && <Notice tone="info">Still adding expenses. Pay now or wait for the final total.</Notice>}
        {!settled && pending.length > 0 && (
          <Notice tone="warning">
            {pending.map(p => (
              <p key={p.id}>You reported {formatMoney(p.amountCents)} via {PAYMENT_METHOD_LABELS[p.method]} on {formatDate(p.createdAt)}. It&apos;ll count once it&apos;s confirmed.</p>
            ))}
          </Notice>
        )}
      </Card>

      {files.length > 0 && (
        <Card>
          <p className="mb-2 text-xs text-ink-3">Receipts</p>
          <AttachmentGallery files={files} size="sm" />
        </Card>
      )}

      {!settled && (balance > 0 ? <PayForm token={token} balance={balance} /> : <Notice tone="info">You&apos;re paid up so far. Thanks!</Notice>)}
    </main>
  )
}
