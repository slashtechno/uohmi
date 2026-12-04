import { getTabsFull, getOrphanedFileKeys } from '@/lib/db'
import { StatusBadge } from '@/components/StatusBadge'
import { formatMoney, timeAgo } from '@/lib/utils'
import Link from 'next/link'
import type { Tab, Item, Payment } from '@/lib/db'
import { OrphanedFilesManager } from '@/components/OrphanedFilesManager'

export const dynamic = 'force-dynamic'

type FullTab = { tab: Tab; items: Item[]; payments: Payment[]; total: number; confirmedPaid: number; balance: number; hasUnconfirmed: boolean }

export default async function DashboardPage() {
  const [fulls, orphanedFileKeys] = await Promise.all([getTabsFull(), getOrphanedFileKeys()])

  const active = fulls.filter(f => f.tab.status !== 'FORGIVEN' && f.tab.status !== 'PAID')
  const archived = fulls.filter(f => f.tab.status === 'FORGIVEN' || f.tab.status === 'PAID')
  const totalOutstanding = active.reduce((s, f) => s + f.balance, 0)

  return (
    <main className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold font-serif">
            <span className="text-accent">uohmi</span>{' '}
            <span className="text-ink-3">/</span>{' '}
            <span className="text-accent-defraymi">defraymi</span>
          </h1>
          <p className="text-ink-2 mt-1">
            {fulls.length === 0
              ? "No invoices yet. Either your friends pay instantly, or you haven't started."
              : `Outstanding: ${formatMoney(totalOutstanding)}`}
          </p>
        </div>
        <Link
          href="/invoices/new"
          className="w-full sm:w-auto inline-flex items-center justify-center px-4 py-2.5 bg-accent text-white font-medium rounded-lg hover:bg-accent-dark transition-colors"
        >
          New invoice
        </Link>
      </div>

      {fulls.length === 0 && (
        <div className="bg-card border border-border rounded-xl p-8 text-center">
          <p className="text-ink-2 text-lg">Create your first invoice</p>
          <p className="text-ink-3 text-sm mt-2">Track who owes you what, slightly sarcastically.</p>
        </div>
      )}

      {fulls.length > 0 && active.length === 0 && (
        <p className="text-ink-2 text-sm mb-3">All settled up. See below for history.</p>
      )}

      <div className="space-y-3">
        {active.map((full) => (
          <InvoiceCard key={full.tab.id} full={full} />
        ))}
      </div>

      {archived.length > 0 && (
        <details className="mt-6 group">
          <summary className="cursor-pointer text-sm font-medium text-ink-2 hover:text-ink select-none list-none flex items-center gap-1.5">
            <span className="transition-transform group-open:rotate-90">▸</span>
            Archived ({archived.length})
          </summary>
          <div className="space-y-3 mt-3">
            {archived.map((full) => (
              <InvoiceCard key={full.tab.id} full={full} />
            ))}
          </div>
        </details>
      )}

      {orphanedFileKeys.length > 0 && (
        <div className="mt-8">
          <OrphanedFilesManager initialOrphans={orphanedFileKeys} />
        </div>
      )}
    </main>
  )
}

function InvoiceCard({ full }: { full: FullTab }) {
  const { tab, items, total, balance, hasUnconfirmed } = full

  return (
    <Link href={`/invoices/${tab.id}`}>
      <div className="bg-card border border-border rounded-xl p-4 md:p-6 hover:border-accent hover:shadow-sm transition-all cursor-pointer">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-medium text-ink truncate">{tab.recipientName}</h3>
              <StatusBadge status={tab.status} hasUnconfirmed={hasUnconfirmed} />
            </div>
            <p className="text-sm text-ink-2">
              {items.length} item{items.length !== 1 ? 's' : ''} · {timeAgo(tab.createdAt)}
            </p>
          </div>
          <div className="text-right">
            {balance > 0 && balance < total ? (
              <>
                <p className="text-lg font-bold text-ink">{formatMoney(balance)} <span className="text-xs font-normal text-ink-2">left</span></p>
                <p className="text-xs text-s-paid-text">{formatMoney(total - balance)} paid of {formatMoney(total)}</p>
              </>
            ) : (
              <p className="text-lg font-bold text-ink">{formatMoney(total)}</p>
            )}
          </div>
        </div>
      </div>
    </Link>
  )
}