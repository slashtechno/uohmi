import { afterEach, expect, spyOn, test } from 'bun:test'
import type { EmailEvent } from './branding'
import type { TabDetail } from './db'
import { emailPayer, pushAdmin } from './notify'

const EVENTS: EmailEvent[] = ['opened', 'items-added', 'finalized', 'reminder', 'cancelled', 'link-updated', 'merged']

const detail = (mode: TabDetail['tab']['mode']): TabDetail => ({
  tab: { id: 't', token: 'tok', status: 'OPEN', mode, createdAt: '', recipientName: 'Ana', recipientEmail: 'ana@example.com' },
  items: [{ id: 'i', tabId: 't', description: 'Pizza', amountCents: 2000, createdAt: '' }],
  payments: [], attachments: [], total: 2000, paid: 0, balance: 2000, pendingPayments: 0,
})

afterEach(() => { process.env.NTFY_TOPIC = '' })

test('memos never email or push, even with a recipient and providers configured', async () => {
  process.env.NTFY_TOPIC = 'topic'
  const fetchSpy = spyOn(globalThis, 'fetch')
  for (const event of EVENTS) expect(await emailPayer(event, detail('memo'))).toBe('skipped')
  await pushAdmin.payPageOpened(detail('memo').tab)
  await pushAdmin.paymentClaimed(detail('memo').tab, 100, 'CASH')
  expect(fetchSpy).not.toHaveBeenCalled()
  fetchSpy.mockRestore()
})

test('invoices without an email address are skipped', async () => {
  const d = detail('onmi')
  d.tab.recipientEmail = undefined
  expect(await emailPayer('reminder', d)).toBe('skipped')
})
