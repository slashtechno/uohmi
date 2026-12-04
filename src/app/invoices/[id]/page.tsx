import { getTabFull, getTabsFull, updateTabStatus, updateTab, deleteItem, deleteTabCascade, mergeTabInto, regenerateTabToken } from '@/lib/db'
import type { Payment } from '@/lib/db'
import { appUrl } from '@/lib/url'
import { confirmPaymentAndMaybeClose, sendReminder, finalizeTab } from '@/lib/tabs'
import { sendTabEmail } from '@/lib/email'
import { AddExpenseForm } from '@/components/AddExpenseForm'
import { ReceiptManager } from '@/components/ReceiptManager'
import { RerollTokenButton } from '@/components/RerollTokenButton'
import { redirect } from 'next/navigation'
import { StatusBadge } from '@/components/StatusBadge'
import { CopyButton } from '@/components/CopyButton'
import { DeleteInvoiceButton } from '@/components/DeleteInvoiceButton'
import { SendReminderButton } from '@/components/SendReminderButton'
import { ConfirmButton } from '@/components/ConfirmButton'
import { MergeButton } from '@/components/MergeButton'
import { Input } from '@/components/Input'
import { formatMoney } from '@/lib/utils'
import { resolveMode } from '@/lib/branding'
import Link from 'next/link'
import { notFound } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [full, allTabsFull] = await Promise.all([getTabFull(id), getTabsFull()])
  if (!full) notFound()

  const { tab, items, payments, total, confirmedPaid, balance, hasUnconfirmed } = full

  const receiptUrls = (tab.receiptFileKeys ?? []).map(key => ({
    key,
    url: `/api/files/${key.split('/').map(encodeURIComponent).join('/')}`,
  }))

  const canEditItems = tab.status === 'OPEN' && payments.length === 0

  async function handleDeleteItem(itemId: string) {
    'use server'
    const current = await getTabFull(tab.id)
    if (!current) return
    const itemBelongsHere = current.items.some(i => i.id === itemId)
    const stillEditable = current.tab.status === 'OPEN' && current.payments.length === 0
    if (!itemBelongsHere || !stillEditable) return
    await deleteItem(itemId)
    redirect(`/invoices/${tab.id}?toast=Item+removed`)
  }

  async function handleDeleteTab() {
    'use server'
    const current = await getTabFull(tab.id)
    if (!current || current.tab.status === 'FORGIVEN') return
    const { tab: t, items, total, balance } = current
    if (t.recipientEmail) {
      await sendTabEmail({ kind: 'cancelled', tab: t, items, total, balance })
    }
    await deleteTabCascade(tab.id)
    redirect('/?toast=Invoice+deleted')
  }

  async function handleEditDetails(formData: FormData) {
    'use server'
    const current = await getTabFull(tab.id)
    if (!current || current.tab.status !== 'OPEN') return
    await updateTab(tab.id, {
      recipientName: formData.get('recipientName') as string,
      recipientEmail: formData.get('recipientEmail') as string,
      notes: formData.get('notes') as string,
      mode: resolveMode(formData.get('mode') as string),
    })
    redirect(`/invoices/${tab.id}?toast=Details+saved`)
  }

  async function handleSendReminder() {
    'use server'
    const current = await getTabFull(tab.id)
    if (!current || !['OPEN', 'CLOSED'].includes(current.tab.status)) return
    await sendReminder(tab.id)
    redirect(`/invoices/${tab.id}?toast=Reminder+sent`)
  }

  async function handleCloseTab() {
    'use server'
    const current = await getTabFull(tab.id)
    if (!current || current.tab.status !== 'OPEN') return
    await finalizeTab(tab.id)
    redirect(`/invoices/${tab.id}?toast=Tab+closed+%26+sent`)
  }

  async function handleRerollToken() {
    'use server'
    await regenerateTabToken(tab.id)
    const current = await getTabFull(tab.id)
    if (current && current.tab.recipientEmail) {
      await sendTabEmail({ kind: 'link-updated', tab: current.tab, items: current.items, total: current.total, balance: current.balance }).catch(() => {})
    }
    redirect(`/invoices/${tab.id}?toast=Payment+link+updated`)
  }

  async function handleMerge(targetId: string) {
    'use server'
    if (!targetId || targetId === tab.id) return
    const [source, target] = await Promise.all([getTabFull(tab.id), getTabFull(targetId)])
    if (!source || source.tab.status === 'FORGIVEN') return
    if (!target || !['OPEN', 'CLOSED'].includes(target.tab.status)) return
    await mergeTabInto(tab.id, targetId)
    let emailFailed = false
    if (target.tab.recipientEmail) {
      const merged = await getTabFull(targetId)
      if (merged) await sendTabEmail({ kind: 'merged', tab: merged.tab, items: merged.items, total: merged.total, balance: merged.balance }).catch(() => { emailFailed = true })
    }
    const toastMsg = emailFailed ? 'Merged+%E2%80%94+notification+email+failed' : 'Invoices+merged'
    const toastKind = emailFailed ? '&toastKind=warning' : ''
    redirect(`/invoices/${targetId}?toast=${toastMsg}${toastKind}`)
  }

  async function handleForgive() {
    'use server'
    const current = await getTabFull(tab.id)
    if (!current || ['PAID', 'FORGIVEN'].includes(current.tab.status)) return
    await updateTabStatus(tab.id, 'FORGIVEN')
    redirect(`/invoices/${tab.id}?toast=Invoice+forgiven`)
  }

  const payUrl = `${appUrl()}/pay/${tab.token}`
  const canEdit = tab.status === 'OPEN'
  const canRemind = tab.status === 'OPEN' || tab.status === 'CLOSED'
  const mergeTargets = allTabsFull.filter(f => f.tab.id !== tab.id && ['OPEN', 'CLOSED'].includes(f.tab.status))

  return (
    <main data-mode={tab.mode} className="max-w-2xl mx-auto px-4 py-8 md:py-12">
      <Link href="/" className="text-accent hover:text-accent-dark text-sm mb-4 inline-block">
        ← Back to dashboard
      </Link>

      <div className="bg-card border border-border rounded-xl p-4 md:p-6 mb-6 animate-fade-in">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h1 className="text-2xl font-bold text-ink font-serif">{tab.recipientName}</h1>
            <p className="text-ink-2 text-sm">{tab.recipientEmail}</p>
          </div>
          <StatusBadge status={tab.status} hasUnconfirmed={hasUnconfirmed} />
        </div>

        {tab.notes && (
          <div className="bg-accent-bg rounded-lg p-3 mb-4">
            <p className="text-accent-dark text-sm italic">&ldquo;{tab.notes}&rdquo;</p>
          </div>
        )}

        <div className="mb-4">
          <div className="flex items-center gap-2 p-2 bg-card-hover rounded-lg">
            <span className="text-xs text-ink-3 truncate flex-1 font-mono">{payUrl}</span>
            <CopyButton text={payUrl} />
            <RerollTokenButton action={handleRerollToken} />
          </div>
          {(tab.receiptFileKeys?.length ?? 0) > 0 && (
            <p className="text-xs text-ink-3 mt-1.5">
              Invoicee can see {tab.receiptFileKeys!.length} receipt{tab.receiptFileKeys!.length !== 1 ? 's' : ''} via this link.
            </p>
          )}
        </div>

        <div className="border-t border-border pt-4 mt-4">
          <div className="flex justify-between items-center mb-2">
            <span className="text-ink-2 text-sm">Total</span>
            <span className={confirmedPaid > 0 ? 'text-ink-2 text-sm' : 'text-lg font-bold text-accent'}>{formatMoney(total)}</span>
          </div>
          {confirmedPaid > 0 && (
            <div className="flex justify-between items-center mb-3">
              <span className="text-ink-2 text-sm">Paid</span>
              <span className="text-s-paid-text text-sm">−{formatMoney(confirmedPaid)}</span>
            </div>
          )}
          <div className={`flex justify-between items-center ${confirmedPaid > 0 ? 'bg-accent-bg rounded-lg px-3 py-2' : ''}`}>
            <span className="text-ink-2 font-medium">Balance</span>
            <span className={`${confirmedPaid > 0 ? 'text-2xl' : 'text-xl'} font-bold ${balance > 0 ? 'text-s-confirm-text' : 'text-s-paid-text'}`}>
              {formatMoney(Math.max(0, balance))}
            </span>
          </div>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 md:p-6 mb-6">
        <h2 className="text-lg font-medium text-ink mb-4">Items ({items.length})</h2>
        <div className="space-y-2">
          {items.map((item) => (
            <div key={item.id} className="flex justify-between items-center py-2 border-b border-border last:border-0 group">
              <span className="text-ink">{item.description}</span>
              <div className="flex items-center gap-3">
                <span className="text-ink-2">{formatMoney(item.amountCents)}</span>
                {canEditItems && (
                  <form action={handleDeleteItem.bind(null, item.id)}>
                    <button type="submit" className="text-ink-3 hover:text-s-confirm-text transition-colors md:opacity-0 md:group-hover:opacity-100" aria-label="Delete item">
                      ✕
                    </button>
                  </form>
                )}
              </div>
            </div>
          ))}
        </div>

        {tab.status === 'OPEN' && <AddExpenseForm tabId={tab.id} />}
      </div>

      <ReceiptManager key={receiptUrls.map(r => r.key).join('|')} tabId={tab.id} initialUrls={receiptUrls} canUpload={tab.status !== 'PAID' && tab.status !== 'FORGIVEN'} />

      {payments.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-4 md:p-6 mb-6">
          <h2 className="text-lg font-medium text-ink mb-4">Payments ({payments.length})</h2>
          <div className="space-y-3">
            {payments.map((payment) => (
              <PaymentCard key={payment.id} payment={payment} tabId={tab.id} />
            ))}
          </div>
        </div>
      )}

      {canEdit && (
        <div className="bg-card border border-border rounded-xl p-4 md:p-6 mb-6">
          <h2 className="text-sm font-medium text-ink-2 mb-3">Edit details</h2>
          <form action={handleEditDetails} className="space-y-3">
            <div className="flex gap-2">
              <Input name="recipientName" defaultValue={tab.recipientName} placeholder="Name" required className="flex-1 px-3 py-2 text-sm" />
              <Input name="recipientEmail" type="email" defaultValue={tab.recipientEmail} placeholder="Email" required className="flex-1 px-3 py-2 text-sm" />
            </div>
            <Input name="notes" defaultValue={tab.notes ?? ''} placeholder="Note (optional)" className="w-full px-3 py-2 text-sm" />
            <select
              name="mode"
              defaultValue={tab.mode}
              className="w-full px-3 py-2 text-sm border border-border rounded-lg bg-card text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-bg transition-colors"
            >
              <option value="defraymi">defraymi — they offered to cover this</option>
              <option value="uohmi">uohmi — you fronted it</option>
            </select>
            <button type="submit" className="px-4 py-2 bg-card border border-border text-ink text-sm font-medium rounded-lg hover:bg-card-hover transition-colors">
              Save
            </button>
          </form>
        </div>
      )}

      {tab.status !== 'FORGIVEN' && mergeTargets.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-4 md:p-6 mb-6">
          <h2 className="text-sm font-medium text-ink-2 mb-3">Merge into another invoice</h2>
          <MergeButton
            targets={mergeTargets.map(({ tab: t, total: tot }) => ({
              id: t.id,
              label: `${t.recipientName}${t.notes ? ` — ${t.notes}` : ''} (${formatMoney(tot)})`,
            }))}
            action={handleMerge}
          />
          <p className="text-xs text-ink-3 mt-2">This invoice&apos;s items and payments will move to the selected invoice, then this one will be deleted.</p>
        </div>
      )}

      {tab.status !== 'FORGIVEN' && (
        <div className="flex flex-col sm:flex-row gap-3">
          {tab.status === 'OPEN' && (
            <ConfirmButton
              label="Close tab & send"
              pendingLabel="Sending…"
              modalTitle="Close tab & send"
              modalMessage={`Finalize this invoice and send ${tab.recipientName} the total. They'll be able to pay via the link.`}
              confirmLabel="Close & send"
              className="flex-1 w-full py-3 px-4 bg-accent text-white font-medium rounded-lg hover:bg-accent-dark transition-colors"
              action={handleCloseTab}
            />
          )}
          {canRemind && <SendReminderButton action={handleSendReminder} />}
          {tab.status !== 'PAID' && (
            <ConfirmButton
              label="Forgive this one"
              pendingLabel="Forgiving…"
              modalTitle="Forgive invoice"
              modalMessage={`Write off what ${tab.recipientName} owes? This can't be undone.`}
              confirmLabel="Forgive"
              className="flex-1 w-full py-3 px-4 bg-s-forgiven-bg text-s-forgiven-text font-medium rounded-lg hover:bg-card-hover transition-colors"
              action={handleForgive}
            />
          )}
          <div className="flex-1"><DeleteInvoiceButton action={handleDeleteTab} /></div>
        </div>
      )}

      {tab.status === 'PAID' && (
        <div className="text-center py-8">
          <p className="text-4xl mb-2">💸</p>
          <p className="text-s-paid-text text-lg font-medium">Paid in full</p>
          <p className="text-ink-2 text-sm mt-1">Well, color me shocked. Paid in full.</p>
        </div>
      )}

      {tab.status === 'FORGIVEN' && (
        <div className="text-center py-8">
          <p className="text-4xl mb-2">🙏</p>
          <p className="text-s-forgiven-text text-lg font-medium">Forgiven</p>
          <p className="text-ink-2 text-sm mt-1">You forgave this one. You&apos;re a saint. A financially irresponsible saint.</p>
        </div>
      )}
    </main>
  )
}

async function PaymentCard({ payment, tabId }: { payment: Payment; tabId: string }) {
  const methodLabels: Record<string, string> = {
    CASH: 'Cash',
    ZELLE: 'Zelle',
    OTHER: 'Other',
  }

  async function handleConfirm() {
    'use server'
    await confirmPaymentAndMaybeClose(payment.id, tabId)
    redirect(`/invoices/${tabId}?toast=Payment+confirmed`)
  }

  return (
    <div className="border border-border rounded-lg p-3">
      <div className="flex justify-between items-start mb-2">
        <div>
          <p className="font-medium text-ink">{formatMoney(payment.amountCents)}</p>
          <p className="text-sm text-ink-2">{methodLabels[payment.method] || payment.method}</p>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full ${payment.confirmed ? 'bg-s-paid-bg text-s-paid-text' : 'bg-s-confirm-bg text-s-confirm-text'}`}>
          {payment.confirmed ? 'Confirmed' : 'Pending'}
        </span>
      </div>

      {payment.senderNote && (
        <p className="text-sm text-ink-2 italic mb-2">&ldquo;{payment.senderNote}&rdquo;</p>
      )}

      {!payment.confirmed && (
        <ConfirmButton
          label="Confirm payment"
          pendingLabel="Confirming…"
          modalTitle="Confirm payment"
          modalMessage={`Mark this ${methodLabels[payment.method] || payment.method} payment of ${formatMoney(payment.amountCents)} as confirmed?`}
          confirmLabel="Confirm"
          className="w-full py-2 px-3 bg-s-paid-bg text-s-paid-text text-sm font-medium rounded-lg hover:bg-s-paid-bg/80 transition-colors"
          action={handleConfirm}
        />
      )}
    </div>
  )
}

