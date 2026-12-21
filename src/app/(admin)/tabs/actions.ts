'use server'
import { z } from 'zod'
import { adminAction, ActionError } from '@/lib/action'
import { isMemo, MODES, TONES } from '@/lib/branding'
import { PAYMENT_METHODS } from '@/lib/db'
import * as tabs from '@/lib/tabs'

// Admin mutations on tabs. Each validates its input here and leaves the rules to lib/tabs.ts.

const text = (max: number) => z.string().trim().max(max)
const optionalText = (max: number) => text(max).optional().transform(v => v || undefined)
const id = z.string().min(1).max(32)
const item = z.object({
  description: text(200).min(1, 'Every item needs a description.'),
  // Negative items are credits or discounts; only zero is meaningless.
  amountCents: z.number().int().min(-100_000_000).max(100_000_000).refine(n => n !== 0, 'Every item needs an amount.'),
  date: z.iso.date().optional(),
})
const files = z.array(z.object({
  key: z.string(),
  name: optionalText(200),
  sha256: z.hash('sha256').optional(),
  purchasedOn: z.iso.date().optional(),
  totalCents: z.number().int().optional(),
})).max(50)
const recipient = {
  recipientName: text(100).min(1, 'Add who this is for.'),
  recipientEmail: z.email('That email address looks wrong.').max(200),
}
const payment = z.object({
  amountCents: z.number().int().positive('Enter an amount above $0.').max(100_000_000),
  method: z.enum(PAYMENT_METHODS),
  note: optionalText(500),
})

/** A delivery failure doesn't fail the action, but the admin should hear about it. */
function withEmailNote(message: string, outcome: { email: string }) {
  return outcome.email === 'failed' ? `${message}, but the email didn't send. Try again from the tab.` : message
}

const createInput = z.object({
  mode: z.enum(MODES),
  title: optionalText(120),
  notes: optionalText(1000),
  recipientName: optionalText(100),
  recipientEmail: z.union([z.email('That email address looks wrong.').max(200), z.literal('')]).optional().transform(v => v || undefined),
  items: z.array(item).max(500),
  attachments: files,
  finalize: z.boolean(),
}).refine(t => isMemo(t.mode) || (t.recipientName && t.recipientEmail), 'Invoices need a name and an email.')
  .refine(t => !isMemo(t.mode) || t.title || t.recipientName, 'Give the memo a title or say who it’s with.')
  .refine(t => isMemo(t.mode) || t.items.length > 0, 'Add at least one item.')

export const createTab = adminAction(async (input: z.input<typeof createInput>) => {
  const data = createInput.parse(input)
  const result = await tabs.createTab(data)
  const message = isMemo(data.mode) ? 'Memo saved' : data.finalize ? 'Invoice sent' : 'Invoice sent, tab is open'
  return { message: withEmailNote(message, result), redirectTo: `/tabs/${result.id}` }
})

export const addItems = adminAction(async (tabId: string, items: z.input<typeof item>[], notify: boolean) => {
  const parsed = z.array(item).min(1).max(500).parse(items)
  const outcome = await tabs.addItems(id.parse(tabId), parsed, z.boolean().parse(notify))
  return { message: withEmailNote(parsed.length === 1 ? 'Item added' : `${parsed.length} items added`, outcome) }
})

export const updateItem = adminAction(async (tabId: string, itemId: string, patch: z.input<typeof item>) => {
  await tabs.updateItem(id.parse(tabId), id.parse(itemId), item.parse(patch))
  return { message: 'Item updated' }
})

export const deleteItem = adminAction(async (tabId: string, itemId: string) => {
  await tabs.deleteItem(id.parse(tabId), id.parse(itemId))
  return { message: 'Item removed' }
})

const detailsInput = z.object({
  title: optionalText(120),
  notes: optionalText(1000),
  recipientName: optionalText(100),
  recipientEmail: z.union([z.email('That email address looks wrong.').max(200), z.literal('')]).optional().transform(v => v || undefined),
  tone: z.enum(TONES).optional(),
})

export const updateDetails = adminAction(async (tabId: string, input: z.input<typeof detailsInput>) => {
  await tabs.updateDetails(id.parse(tabId), detailsInput.parse(input))
  return { message: 'Details saved' }
})

export const closeTab = adminAction(async (tabId: string) => {
  const outcome = await tabs.closeTab(id.parse(tabId))
  return { message: withEmailNote(outcome.settled ? 'Closed. Already paid in full' : 'Tab closed', outcome) }
})

export const reopenTab = adminAction(async (tabId: string) => {
  await tabs.reopenTab(id.parse(tabId))
  return { message: 'Memo reopened' }
})

export const sendReminder = adminAction(async (tabId: string) => {
  const outcome = await tabs.sendReminder(id.parse(tabId))
  if (outcome.email === 'failed') throw new ActionError("The reminder didn't send. Try again in a minute.")
  return { message: 'Reminder sent' }
})

export const forgive = adminAction(async (tabId: string) => {
  await tabs.forgive(id.parse(tabId))
  return { message: 'Forgiven' }
})

export const rotateLink = adminAction(async (tabId: string) => {
  return { message: withEmailNote('Payment link replaced', await tabs.rotateLink(id.parse(tabId))) }
})

const convertInput = z.object({ ...recipient, tone: z.enum(TONES), finalize: z.boolean(), title: optionalText(120), notes: optionalText(1000) })

export const convertToInvoice = adminAction(async (tabId: string, input: z.input<typeof convertInput>) => {
  const data = convertInput.parse(input)
  return { message: withEmailNote(data.finalize ? 'Invoice sent' : 'Invoice sent, tab is open', await tabs.convertToInvoice(id.parse(tabId), data)) }
})

export const mergeInto = adminAction(async (sourceId: string, targetId: string) => {
  const target = id.parse(targetId)
  const outcome = await tabs.mergeInto(id.parse(sourceId), target)
  return { message: withEmailNote('Tabs merged', outcome), redirectTo: `/tabs/${target}` }
})

export const deleteTab = adminAction(async (tabId: string, notifyPayer: boolean) => {
  const outcome = await tabs.deleteTab(id.parse(tabId), z.boolean().parse(notifyPayer))
  // The tab is gone from view, so "try again from the tab" wouldn't apply.
  return { message: outcome.email === 'failed' ? "Deleted, but the cancellation email didn't send." : 'Deleted', redirectTo: '/' }
})

export const restoreTab = adminAction(async (tabId: string) => {
  const tab = id.parse(tabId)
  await tabs.restoreTab(tab)
  return { message: 'Restored', redirectTo: `/tabs/${tab}` }
})

export const confirmPayment = adminAction(async (tabId: string, paymentId: string) => {
  await tabs.confirmPayment(id.parse(tabId), id.parse(paymentId))
  return { message: 'Payment confirmed' }
})

export const rejectPayment = adminAction(async (tabId: string, paymentId: string) => {
  await tabs.rejectPayment(id.parse(tabId), id.parse(paymentId))
  return { message: 'Payment removed' }
})

export const recordPayment = adminAction(async (tabId: string, input: z.input<typeof payment>) => {
  await tabs.recordPayment(id.parse(tabId), payment.parse(input))
  return { message: 'Payment recorded' }
})

export const attachFiles = adminAction(async (tabId: string, input: z.input<typeof files>) => {
  const parsed = files.min(1).parse(input)
  await tabs.attachFiles(id.parse(tabId), parsed)
  return { message: parsed.length === 1 ? 'Receipt attached' : `${parsed.length} receipts attached` }
})

export const removeAttachment = adminAction(async (tabId: string, key: string) => {
  await tabs.removeAttachment(id.parse(tabId), z.string().parse(key))
  return { message: 'Receipt removed' }
})
