import { isMemo } from './branding'
import type { Payment, Tab, Totals } from './db'

// What can be done to a tab in its current state. Pages read this to show controls and the
// operations in tabs.ts check it again, so a stale page can't do something no longer allowed.

type TabState = { tab: Tab; payments: Pick<Payment, 'confirmed'>[] } & Pick<Totals, 'balance'>

export function capabilities({ tab, payments }: TabState) {
  const memo = isMemo(tab.mode)
  const open = tab.status === 'OPEN'
  const live = open || tab.status === 'CLOSED'
  const hasPayer = !!tab.recipientName
  return {
    addItems: open,
    // Once someone has paid against a total, changing its items would change what they paid for.
    editItems: open && payments.length === 0,
    attach: live,
    editDetails: live,
    /** Invoice: finalize and send the total. Memo: mark done. */
    close: open,
    reopen: memo && tab.status === 'CLOSED',
    remind: !memo && live,
    recordPayment: live && hasPayer,
    forgive: live && hasPayer,
    rotateLink: !memo && live,
    merge: live,
    convertToInvoice: memo && live,
  }
}

export type Capabilities = ReturnType<typeof capabilities>

/** Name shown for a tab: its title, else who it's for. */
export function tabLabel(tab: Pick<Tab, 'title' | 'recipientName' | 'mode'>): string {
  return tab.title || tab.recipientName || (isMemo(tab.mode) ? 'Untitled memo' : 'Untitled invoice')
}

export type BadgeTone = 'open' | 'closed' | 'paid' | 'forgiven' | 'confirm' | 'memo'

export function statusBadge(tab: Pick<Tab, 'status' | 'mode'>, totals: Pick<Totals, 'total' | 'balance' | 'pendingPayments'>): { tone: BadgeTone; label: string } {
  if (totals.pendingPayments > 0) return { tone: 'confirm', label: 'Payment to confirm' }
  const memo = isMemo(tab.mode)
  switch (tab.status) {
    case 'OPEN':
      if (totals.total > 0 && totals.balance <= 0) return { tone: 'paid', label: 'Paid up so far' }
      return memo ? { tone: 'memo', label: 'Tracking' } : { tone: 'open', label: 'Running tab' }
    case 'CLOSED':
      return memo ? { tone: 'forgiven', label: 'Closed' } : { tone: 'closed', label: 'Awaiting payment' }
    case 'PAID':
      return { tone: 'paid', label: memo ? 'Settled' : 'Paid' }
    case 'FORGIVEN':
      return { tone: 'forgiven', label: memo ? 'Written off' : 'Forgiven' }
  }
}

/** Settled tabs, and closed memos nobody owes on, move to the dashboard's archive. */
export function isArchived(tab: Pick<Tab, 'status' | 'mode' | 'recipientName'>): boolean {
  if (tab.status === 'PAID' || tab.status === 'FORGIVEN') return true
  return isMemo(tab.mode) && tab.status === 'CLOSED' && !tab.recipientName
}
