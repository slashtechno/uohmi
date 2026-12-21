import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { NoteQuote } from '@/components/ui/Notice'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { accentStyle, isMemo } from '@/lib/branding'
import { getTab, getTabDetail, listTabSummaries } from '@/lib/db'
import { formatDate, formatMoney, timeAgo } from '@/lib/format'
import { payUrl } from '@/lib/notify'
import { capabilities, statusBadge, tabLabel } from '@/lib/tab-rules'
import { DetailsCard } from './DetailsCard'
import { ItemsCard } from './ItemsCard'
import { PayLink } from './PayLink'
import { PaymentsCard } from './PaymentsCard'
import { ReceiptsCard } from './ReceiptsCard'
import { TabActions } from './TabActions'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tab = await getTab((await params).id)
  return { title: tab ? tabLabel(tab) : 'Not found' }
}

/** "3 hours ago" if a reminder went out in the last day, for the reminder dialog's warning. */
function remindedWithinADay(at: string | undefined) {
  return at && Date.now() - Date.parse(at) < 24 * 60 * 60 * 1000 ? timeAgo(at) : undefined
}

export default async function TabPage({ params }: Props) {
  const { id } = await params
  const [detail, summaries] = await Promise.all([getTabDetail(id), listTabSummaries()])
  if (!detail) notFound()

  const { tab, items, payments, attachments, total, paid, balance } = detail
  const can = capabilities(detail)
  const memo = isMemo(tab.mode)
  const badge = statusBadge(tab, detail)
  // An invoice can't merge into a memo (its payer would lose the link).
  const mergeTargets = can.merge
    ? summaries
      .filter(s => s.tab.id !== tab.id && capabilities({ tab: s.tab, payments: [], balance: s.balance }).merge && (memo || !isMemo(s.tab.mode)))
      .map(s => ({ id: s.tab.id, label: `${tabLabel(s.tab)}${isMemo(s.tab.mode) ? ' (memo)' : ''} · ${formatMoney(s.total)}` }))
    : []
  const files = attachments.map(a => ({ key: a.key, name: a.name, url: `/api/files/${a.key}` }))

  return (
    <main style={accentStyle(tab.mode)} className="mx-auto max-w-2xl space-y-6 px-4 py-8 md:py-12">
      <Button asChild variant="link" size="sm" className="px-0"><Link href="/"><ArrowLeft />Dashboard</Link></Button>

      <Card className="animate-fade-in space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wide text-accent-dark">{memo ? 'Memo' : `Invoice · ${tab.mode}`}</p>
            <h1 className="font-serif text-2xl font-bold text-ink">{tabLabel(tab)}</h1>
            <p className="text-sm text-ink-2">
              {[tab.title && tab.recipientName, tab.recipientEmail, `Started ${formatDate(tab.createdAt)}`].filter(Boolean).join(' · ')}
            </p>
          </div>
          <StatusBadge {...badge} />
        </div>

        <NoteQuote>{tab.notes}</NoteQuote>
        {!memo && <PayLink tabId={tab.id} url={payUrl(tab.token)} canRotate={can.rotateLink} attachmentCount={attachments.length} />}

        <dl className="space-y-2 border-t border-border pt-4 tabular">
          {paid > 0 && (
            <>
              <div className="flex justify-between text-sm text-ink-2"><dt>Total</dt><dd>{formatMoney(total)}</dd></div>
              <div className="flex justify-between text-sm"><dt className="text-ink-2">Paid</dt><dd className="text-s-paid-text">−{formatMoney(paid)}</dd></div>
            </>
          )}
          {tab.recipientName || paid > 0 ? (
            <div className="flex items-center justify-between rounded-lg bg-accent-bg px-3 py-2">
              <dt className="font-medium text-ink-2">Balance</dt>
              <dd className={`text-2xl font-bold ${balance > 0 ? 'text-s-confirm-text' : 'text-s-paid-text'}`}>{formatMoney(Math.max(0, balance))}</dd>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <dt className="font-medium text-ink-2">Total</dt>
              <dd className="text-2xl font-bold text-accent">{formatMoney(total)}</dd>
            </div>
          )}
        </dl>
      </Card>

      <ItemsCard tabId={tab.id} items={items} canAdd={can.addItems} canEdit={can.editItems} canNotify={!memo && tab.status === 'OPEN'} recipientName={tab.recipientName} />
      {(files.length > 0 || can.attach) && <ReceiptsCard tabId={tab.id} files={files} canEdit={can.attach} />}
      {(payments.length > 0 || can.recordPayment) && <PaymentsCard tabId={tab.id} payments={payments} balance={balance} canRecord={can.recordPayment} />}
      {can.editDetails && <DetailsCard tab={tab} />}

      <TabActions
        tab={{ id: tab.id, mode: tab.mode, status: tab.status, label: tabLabel(tab), title: tab.title, notes: tab.notes, recipientName: tab.recipientName, recipientEmail: tab.recipientEmail, recentReminder: remindedWithinADay(tab.lastRemindedAt) }}
        can={can}
        mergeTargets={mergeTargets}
      />

      {tab.status === 'PAID' && <Outcome emoji="💸" title={memo ? 'Settled' : 'Paid in full'} body={memo ? 'All square.' : 'Well, color me shocked. Paid in full.'} />}
      {tab.status === 'FORGIVEN' && <Outcome emoji="🙏" title={memo ? 'Written off' : 'Forgiven'} body={memo ? 'Let it go.' : "You forgave this one. You're a saint. A financially irresponsible saint."} />}
    </main>
  )
}

function Outcome({ emoji, title, body }: { emoji: string; title: string; body: string }) {
  return (
    <div className="py-6 text-center">
      <p className="mb-2 text-4xl">{emoji}</p>
      <p className="text-lg font-medium text-ink">{title}</p>
      <p className="mt-1 text-sm text-ink-2">{body}</p>
    </div>
  )
}
