import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { render } from 'react-email'
import { Resend } from 'resend'
import { TabEmail } from '@/emails/TabEmail'
import { isMemo, type EmailEvent } from './branding'
import type { TabDetail } from './db'
import { appUrl, env } from './env'
import { formatMoney } from './format'
import { tabLabel } from './tab-rules'

// Every message the app sends, to the payer (email) or the admin (ntfy push). Memos never notify
// anyone: the check is here, once, rather than at each call site.

// Subject amounts are the balance, so partially paid invoices show what's still due. Title Case and
// neutral wording keep them out of spam folders.
const SUBJECTS: Record<EmailEvent, (balance: string) => string> = {
  opened: b => `New Invoice: ${b}`,
  'items-added': b => `Invoice Updated: Now ${b}`,
  finalized: b => `Invoice Ready: ${b}`,
  reminder: b => `Payment Due: ${b}`,
  cancelled: () => 'Invoice Cancelled',
  'link-updated': b => `Payment Link Updated: ${b}`,
  merged: b => `Invoices Combined: ${b}`,
}

export const payUrl = (token: string) => `${appUrl()}/pay/${token}`

export type EmailOutcome = 'sent' | 'skipped'

/** Emails the tab's payer. Skips memos and tabs without an email address. */
export async function emailPayer(
  event: EmailEvent,
  detail: TabDetail,
  extra: { latest?: string; replacedLink?: boolean } = {},
): Promise<EmailOutcome> {
  const { tab } = detail
  if (isMemo(tab.mode) || !tab.recipientEmail) return 'skipped'

  const email = TabEmail({
    event,
    tone: tab.mode,
    recipientName: tab.recipientName ?? 'there',
    title: tab.title,
    notes: tab.notes,
    items: detail.items,
    total: detail.total,
    balance: detail.balance,
    attachmentCount: detail.attachments.length,
    payUrl: payUrl(tab.token),
    ...extra,
  })
  const subject = SUBJECTS[event](formatMoney(Math.max(0, detail.balance)))
  const [html, text] = await Promise.all([render(email), render(email, { plainText: true })])

  const e = env()
  if (e.RESEND_API_KEY) {
    const { error } = await new Resend(e.RESEND_API_KEY).emails.send({
      from: e.RESEND_FROM_EMAIL!, to: tab.recipientEmail, bcc: e.ADMIN_BCC_EMAIL, subject, html, text,
      // Replies reach you rather than the sending address, which payers trust more than a no-reply.
      replyTo: e.REPLY_TO_EMAIL ?? e.ADMIN_BCC_EMAIL,
    })
    if (error) throw new Error(`Resend: ${error.message}`)
  } else if (e.NODE_ENV !== 'production') {
    const dir = path.join(process.cwd(), '.data', 'emails')
    await mkdir(dir, { recursive: true })
    const file = path.join(dir, `${Date.now()}-${event}.html`)
    await writeFile(file, html)
    console.log(`[email] ${subject} → ${tab.recipientEmail}\n        ${file}`)
  } else {
    throw new Error('RESEND_API_KEY is not set')
  }
  return 'sent'
}

async function push(opts: { title: string; message: string; priority?: 'default' | 'high'; tags: string[]; click?: string }) {
  const { NTFY_TOPIC } = env()
  if (!NTFY_TOPIC) return
  try {
    await fetch(`https://ntfy.sh/${NTFY_TOPIC}`, {
      method: 'POST',
      headers: {
        Title: opts.title,
        Priority: opts.priority ?? 'default',
        Tags: opts.tags.join(','),
        ...(opts.click ? { Click: opts.click } : {}),
      },
      body: opts.message,
    })
  } catch (e) {
    console.error('ntfy failed', e)
  }
}

type PushTab = TabDetail['tab']
const who = (tab: PushTab) => (env().NTFY_INCLUDE_PII ? tabLabel(tab) : 'They')
const adminUrl = (tab: PushTab) => `${appUrl()}/tabs/${tab.id}`

/** Pushes to the admin. Memos have no payer activity to report. */
export const pushAdmin = {
  payPageOpened: (tab: PushTab) =>
    isMemo(tab.mode) ? undefined : push({ title: "They're looking", message: `${who(tab)} opened the pay page.`, tags: ['eyes'], click: adminUrl(tab) }),
  paymentClaimed: (tab: PushTab, amount: number, method: string) =>
    isMemo(tab.mode) ? undefined : push({
      title: 'Payment claimed', priority: 'high', tags: ['moneybag'], click: adminUrl(tab),
      // ntfy.sh topics are public to anyone who knows the name, so the amount is only included with NTFY_INCLUDE_PII.
      message: env().NTFY_INCLUDE_PII
        ? `${who(tab)} says they paid ${formatMoney(amount)} via ${method}. Confirm it?`
        : `They say they paid via ${method}. Confirm it?`,
    }),
}
