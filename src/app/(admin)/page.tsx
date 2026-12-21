import Link from 'next/link'
import { ChevronRight, NotebookPen, Plus } from 'lucide-react'
import { Wordmark } from '@/components/Wordmark'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { accentStyle, isMemo } from '@/lib/branding'
import { cn } from '@/lib/cn'
import { findUnreferencedFiles, listTabSummaries, type TabSummary } from '@/lib/db'
import { formatMoney, plural, timeAgo } from '@/lib/format'
import { isArchived, statusBadge, tabLabel } from '@/lib/tab-rules'
import { OrphanedFiles } from './OrphanedFiles'

export const dynamic = 'force-dynamic'

const FILTERS = { all: 'All', invoices: 'Invoices', memos: 'Memos' } as const
type Filter = keyof typeof FILTERS

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams
  const filter: Filter = show === 'invoices' || show === 'memos' ? show : 'all'
  const [summaries, orphaned] = await Promise.all([
    listTabSummaries(),
    // Storage is optional in GSDB; without it there's simply nothing to clean up.
    findUnreferencedFiles().then(f => f.orphaned, e => { console.error('Listing stored files failed', e); return [] }),
  ])

  const owed = summaries
    .filter(s => !isArchived(s.tab) && s.tab.recipientName)
    .reduce((sum, s) => sum + Math.max(0, s.balance), 0)
  // Counts match what the list shows: archived tabs sit in their own section below.
  const open = summaries.filter(s => !isArchived(s.tab))
  const counts = { all: open.length, invoices: open.filter(s => !isMemo(s.tab.mode)).length, memos: open.filter(s => isMemo(s.tab.mode)).length }
  const shown = summaries.filter(s => filter === 'all' || (filter === 'memos') === isMemo(s.tab.mode))
  // Payments waiting for confirmation first, then newest.
  const active = shown.filter(s => !isArchived(s.tab)).sort((a, b) => Number(b.pendingPayments > 0) - Number(a.pendingPayments > 0))
  const archived = shown.filter(s => isArchived(s.tab))

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 md:py-12">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Wordmark className="text-3xl" />
          <p className="mt-1 text-ink-2">
            {summaries.length === 0 ? 'Nothing tracked yet.' : <>Owed to you: <span className="font-medium text-ink tabular">{formatMoney(owed)}</span></>}
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild className="flex-1 sm:flex-none"><Link href="/tabs/new?mode=memo"><NotebookPen />New memo</Link></Button>
          <Button asChild variant="primary" className="flex-1 sm:flex-none"><Link href="/tabs/new"><Plus />New invoice</Link></Button>
        </div>
      </header>

      {summaries.length > 0 && (
        <nav className="mb-4 flex gap-1" aria-label="Filter">
          {(Object.keys(FILTERS) as Filter[]).map(f => (
            <Link
              key={f}
              href={f === 'all' ? '/' : `/?show=${f}`}
              aria-current={f === filter ? 'page' : undefined}
              className={cn('rounded-full px-3 py-1 text-sm transition-colors', f === filter ? 'bg-ink text-bg' : 'text-ink-2 hover:bg-card-hover')}
            >
              {FILTERS[f]} <span className={f === filter ? 'opacity-70' : 'text-ink-3'}>{counts[f]}</span>
            </Link>
          ))}
        </nav>
      )}

      {summaries.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-lg text-ink-2">Create your first invoice or memo</p>
          <p className="mt-2 text-sm text-ink-3">Invoices go to whoever owes you. Memos are just for you.</p>
        </Card>
      ) : active.length === 0 ? (
        <p className="mb-3 text-sm text-ink-2">All settled up{archived.length > 0 && '. History is below'}.</p>
      ) : (
        <ul className="space-y-3">{active.map(s => <TabCard key={s.tab.id} summary={s} />)}</ul>
      )}

      {archived.length > 0 && (
        <details className="group mt-6">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-ink-2 select-none hover:text-ink">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
            Archived <span className="text-ink-3">{archived.length}</span>
          </summary>
          <ul className="mt-3 space-y-3">{archived.map(s => <TabCard key={s.tab.id} summary={s} />)}</ul>
        </details>
      )}

      {orphaned.length > 0 && <OrphanedFiles keys={orphaned} />}
    </main>
  )
}

function TabCard({ summary }: { summary: TabSummary }) {
  const { tab, itemCount, total, balance, paid } = summary
  const badge = statusBadge(tab, summary)
  const memo = isMemo(tab.mode)
  const partial = paid > 0 && balance > 0
  const subtitle = [memo ? 'Memo' : 'Invoice', tab.title && tab.recipientName, plural(itemCount, 'item'), tab.status === 'CLOSED' && tab.closedAt ? `closed ${timeAgo(tab.closedAt)}` : timeAgo(tab.createdAt)].filter(Boolean).join(' · ')

  return (
    <li>
      <Link
        href={`/tabs/${tab.id}`}
        style={accentStyle(tab.mode)}
        className="block rounded-xl border border-border border-l-4 border-l-accent bg-card p-4 transition-all hover:shadow-sm md:px-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <h3 className="truncate font-medium text-ink">{tabLabel(tab)}</h3>
              <StatusBadge {...badge} />
            </div>
            <p className="text-sm text-ink-2">{subtitle}</p>
          </div>
          <div className="text-right tabular">
            {partial ? (
              <>
                <p className="text-lg font-bold text-ink">{formatMoney(balance)} <span className="text-xs font-normal text-ink-2">left</span></p>
                <p className="text-xs text-s-paid-text">{formatMoney(paid)} of {formatMoney(total)} paid</p>
              </>
            ) : (
              <p className="text-lg font-bold text-ink">{formatMoney(total)}</p>
            )}
          </div>
        </div>
      </Link>
    </li>
  )
}
