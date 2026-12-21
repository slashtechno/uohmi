import { isMemo, type EmailEvent, type Tone } from './branding'
import * as db from './db'
import { ActionError } from './action'
import { UPLOAD_KEY } from './files'
import { emailPayer, type EmailOutcome } from './notify'
import { capabilities, type Capabilities } from './tab-rules'

// Tab operations. Each one re-reads the tab and checks it still allows the change, then notifies
// the payer where that applies (notify.ts skips memos). Inputs are already validated (actions.ts).

type Outcome = { email: EmailOutcome | 'failed' }

async function load(id: string, need?: keyof Capabilities): Promise<db.TabDetail> {
  const detail = await db.getTabDetail(id)
  if (!detail) throw new ActionError('That tab no longer exists.')
  if (need && !capabilities(detail)[need]) throw new ActionError('That tab has changed since this page loaded. Refresh and try again.')
  return detail
}

/** Sends an email without letting a delivery failure undo the change that prompted it. */
async function send(event: EmailEvent, detail: db.TabDetail, extra?: Parameters<typeof emailPayer>[2]): Promise<Outcome> {
  try {
    return { email: await emailPayer(event, detail, extra) }
  } catch (e) {
    console.error(`email ${event} for tab ${detail.tab.id} failed`, e)
    return { email: 'failed' }
  }
}

async function notify(event: EmailEvent, tabId: string, extra?: Parameters<typeof emailPayer>[2]): Promise<Outcome> {
  const detail = await db.getTabDetail(tabId)
  return detail ? send(event, detail, extra) : { email: 'skipped' }
}

/** Closes a tab and sends the final total, unless nothing is owed (then it may settle as paid). */
async function finalizeTab(id: string): Promise<Outcome & { settled: boolean }> {
  await db.setTabStatus(id, 'CLOSED')
  await settleIfPaid(id)
  const detail = await load(id)
  const settled = detail.tab.status === 'PAID'
  if (isMemo(detail.tab.mode) || detail.balance <= 0) return { email: 'skipped', settled }
  return { ...(await send('finalized', detail)), settled }
}

/** Marks a closed tab paid once confirmed payments cover it. A running tab stays open. */
async function settleIfPaid(id: string) {
  const detail = await load(id)
  if (detail.tab.status === 'CLOSED' && detail.total > 0 && detail.balance <= 0) await db.setTabStatus(id, 'PAID')
}

interface Recipient { recipientName: string; recipientEmail: string }

type CreateInput = Omit<db.NewTab, 'mode'> & {
  mode: db.Tab['mode']
  items: db.NewItem[]
  attachments: { key: string; name?: string }[]
  /** Invoices only: send now and keep adding, or send the final total. */
  finalize: boolean
}

export async function createTab(input: CreateInput): Promise<{ id: string } & Outcome> {
  const { items, attachments, finalize, ...fields } = input
  assertUploadKeys(attachments)
  const tab = await db.createTab(fields)
  try {
    await Promise.all([db.addItems(tab.id, items), db.addAttachments(tab.id, attachments)])
  } catch (e) {
    // Don't leave a half-made tab behind for a retry to duplicate.
    await db.purgeTab(tab.id).catch(console.error)
    throw e
  }
  if (isMemo(tab.mode)) return { id: tab.id, email: 'skipped' }
  if (finalize) return { id: tab.id, ...(await finalizeTab(tab.id)) }
  return { id: tab.id, ...(await notify('opened', tab.id)) }
}

export async function addItems(id: string, items: db.NewItem[], notifyPayer: boolean): Promise<Outcome> {
  await load(id, 'addItems')
  await db.addItems(id, items)
  if (!notifyPayer) return { email: 'skipped' }
  return notify('items-added', id, { latest: items.map(i => i.description).join(', ') })
}

async function loadItem(id: string, itemId: string) {
  const detail = await load(id, 'editItems')
  if (!detail.items.some(i => i.id === itemId)) throw new ActionError('That item is no longer on this tab.')
}

export async function updateItem(id: string, itemId: string, patch: db.NewItem) {
  await loadItem(id, itemId)
  await db.updateItem(itemId, patch)
}

export async function deleteItem(id: string, itemId: string) {
  await loadItem(id, itemId)
  await db.deleteItem(itemId)
}

export async function updateDetails(id: string, fields: { title?: string; notes?: string; recipientName?: string; recipientEmail?: string; tone?: Tone }) {
  const { tab } = await load(id, 'editDetails')
  const { tone, ...rest } = fields
  if (!isMemo(tab.mode) && (!rest.recipientName || !rest.recipientEmail)) {
    throw new ActionError('Invoices need a name and an email.')
  }
  await db.updateTab(id, { ...rest, ...(tone && !isMemo(tab.mode) ? { mode: tone } : {}) })
}

/** Closing a tab that's already paid off settles it instead; nobody gets a $0 total. */
export async function closeTab(id: string): Promise<Outcome & { settled: boolean }> {
  await load(id, 'close')
  return finalizeTab(id)
}

export async function reopenTab(id: string) {
  await load(id, 'reopen')
  await db.setTabStatus(id, 'OPEN')
}

export async function sendReminder(id: string): Promise<Outcome> {
  await load(id, 'remind')
  const outcome = await notify('reminder', id)
  if (outcome.email === 'sent') await db.markReminded(id)
  return outcome
}

export async function forgive(id: string) {
  await load(id, 'forgive')
  await db.setTabStatus(id, 'FORGIVEN')
}

export async function rotateLink(id: string): Promise<Outcome> {
  await load(id, 'rotateLink')
  await db.rotateToken(id)
  return notify('link-updated', id)
}

/** The title and note are passed in because they become visible to the payer; the form shows them first. */
export async function convertToInvoice(id: string, input: Recipient & { tone: Tone; finalize: boolean; title?: string; notes?: string }): Promise<Outcome> {
  const { tab } = await load(id, 'convertToInvoice')
  await db.updateTab(id, { mode: input.tone, recipientName: input.recipientName, recipientEmail: input.recipientEmail, title: input.title, notes: input.notes })
  if (input.finalize) return finalizeTab(id)
  // A closed memo sent as an open tab is reopened, so the "still adding" email is true.
  if (tab.status === 'CLOSED') await db.setTabStatus(id, 'OPEN')
  return notify('opened', id)
}

/** Memos can merge into anything; an invoice can't merge into a memo, which would hide it from its payer. */
export async function mergeInto(sourceId: string, targetId: string): Promise<Outcome> {
  if (sourceId === targetId) throw new ActionError("A tab can't merge into itself.")
  const [source, target] = await Promise.all([load(sourceId, 'merge'), load(targetId, 'merge')])
  if (isMemo(target.tab.mode) && !isMemo(source.tab.mode)) throw new ActionError("An invoice can't merge into a memo.")
  await db.mergeTab(sourceId, targetId)
  // The source payer's link stops working; tell them only if they're the same person as the target's.
  const replacedLink = !isMemo(source.tab.mode) && !!source.tab.recipientEmail && source.tab.recipientEmail === target.tab.recipientEmail
  return notify('merged', targetId, { replacedLink })
}

/**
 * Hides a tab; it can be restored until it's purged (lib/housekeeping.ts). With `notifyPayer`, a live
 * invoice's payer is told it's cancelled, which restoring can't take back.
 */
export async function deleteTab(id: string, notifyPayer: boolean): Promise<Outcome> {
  const detail = await load(id)
  const live = detail.tab.status === 'OPEN' || detail.tab.status === 'CLOSED'
  // Delete first, so a failed delete never tells the payer it's cancelled.
  await db.softDeleteTab(id)
  return notifyPayer && live ? send('cancelled', detail) : { email: 'skipped' }
}

export async function restoreTab(id: string) {
  const tab = await db.getTab(id)
  if (!tab?.deletedAt) throw new ActionError('That tab is no longer in the trash.')
  await db.restoreTab(id)
}

// ── Payments ────────────────────────────────────────────────────────────────

async function loadPayment(id: string, paymentId: string) {
  const detail = await load(id)
  const payment = detail.payments.find(p => p.id === paymentId)
  if (!payment) throw new ActionError('That payment is no longer on this tab.')
  return payment
}

export async function confirmPayment(id: string, paymentId: string) {
  await loadPayment(id, paymentId)
  await db.confirmPayment(paymentId)
  await settleIfPaid(id)
}

export async function rejectPayment(id: string, paymentId: string) {
  const payment = await loadPayment(id, paymentId)
  if (payment.confirmed) throw new ActionError('Confirmed payments stay on record.')
  await db.deletePayment(paymentId)
}

type PaymentInput = { amountCents: number; method: db.PaymentMethod; note?: string }

/** A payment the admin saw happen (e.g. cash in hand), so it's confirmed from the start. */
export async function recordPayment(id: string, p: PaymentInput) {
  await load(id, 'recordPayment')
  await db.addPayment({ tabId: id, amountCents: p.amountCents, method: p.method, confirmed: true, senderNote: p.note })
  await settleIfPaid(id)
}

/** A payer says they paid; it waits for the admin to confirm. */
export async function claimPayment(token: string, p: PaymentInput) {
  const tab = await db.getTabByToken(token)
  if (!tab || (tab.status !== 'OPEN' && tab.status !== 'CLOSED')) throw new ActionError('This invoice is no longer accepting payments.')
  await db.addPayment({ tabId: tab.id, amountCents: p.amountCents, method: p.method, confirmed: false, senderNote: p.note })
  return tab
}

// ── Attachments ─────────────────────────────────────────────────────────────

function assertUploadKeys(files: { key: string }[]) {
  if (files.some(f => !UPLOAD_KEY.test(f.key))) throw new ActionError('One of the files is not a finished upload.')
}

export async function attachFiles(id: string, files: { key: string; name?: string }[]) {
  assertUploadKeys(files)
  const { attachments } = await load(id, 'attach')
  const existing = new Set(attachments.map(a => a.key))
  await db.addAttachments(id, files.filter(f => !existing.has(f.key)))
}

export async function removeAttachment(id: string, key: string) {
  const { attachments } = await load(id, 'attach')
  if (!attachments.some(a => a.key === key)) throw new ActionError('That file is no longer attached.')
  await db.removeAttachment(key)
}
