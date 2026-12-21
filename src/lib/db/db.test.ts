import { describe, expect, test } from 'bun:test'
import { getDriver } from './driver'
import * as db from '.'
import { itemRow, paymentRow, tabRow } from './schema'

describe('row coercion', () => {
  test('null, missing and blank cells all read as unset', () => {
    const base = { id: 't1', token: 'x', status: 'OPEN', createdAt: '2026-01-01T00:00:00.000Z', mode: 'uohmi' }
    for (const blank of [null, undefined, '']) {
      expect(tabRow.parse({ ...base, notes: blank, title: blank }).notes).toBeUndefined()
    }
  })

  test('only the literal "memo" is a memo; legacy tone names are the default tone', () => {
    const base = { id: 't1', token: 'x', status: 'OPEN', createdAt: '' }
    expect(tabRow.parse({ ...base, mode: 'memo' }).mode).toBe('memo')
    expect(tabRow.parse({ ...base, mode: 'uohmi' }).mode).toBe('uohmi')
    for (const legacy of ['defraymi', 'spotmi', 'onmi', '', null, 'MEMO']) {
      expect(tabRow.parse({ ...base, mode: legacy }).mode).toBe('onu')
    }
  })

  test('sheet strings become numbers and booleans', () => {
    expect(itemRow.parse({ id: 'i', tabId: 't', description: 'x', amountCents: '1250', createdAt: '' }).amountCents).toBe(1250)
    const payment = paymentRow.parse({ id: 'p', tabId: 't', amountCents: '500', method: 'ZELLE', confirmed: 'TRUE', createdAt: '' })
    expect(payment).toMatchObject({ amountCents: 500, confirmed: true })
    expect(() => itemRow.parse({ id: 'i', tabId: 't', description: 'x', amountCents: 'abc', createdAt: '' })).toThrow()
  })
})

describe('local driver round trip', () => {
  test('create, merge and delete keep items, payments and files with their tab', async () => {
    const a = await db.createTab({ mode: 'onu', recipientName: 'Ana', recipientEmail: 'ana@example.com' })
    const b = await db.createTab({ mode: 'memo', title: 'Trip' })
    await db.addItems(a.id, [{ description: 'Pizza', amountCents: 2000 }, { description: 'Tip', amountCents: 400 }])
    await db.addItems(b.id, [{ description: 'Gas', amountCents: 3000 }])
    await db.addPayment({ tabId: b.id, amountCents: 1000, method: 'CASH', confirmed: true })
    await db.addAttachments(b.id, [{ key: 'uploads/aaaaaaaaaaaaaaaa.png' }])

    expect(await db.getTabByToken(b.token)).toBeNull()  // memos have no pay link

    await db.mergeTab(b.id, a.id)
    const merged = await db.getTabDetail(a.id)
    expect(merged).toMatchObject({ total: 5400, paid: 1000, balance: 4400 })
    expect(merged?.items.map(i => i.description)).toEqual(['Pizza', 'Tip', 'Gas'])
    expect(merged?.attachments).toHaveLength(1)
    expect(await db.getTab(b.id)).toBeNull()

  })

  test('a deleted tab is hidden but restorable, and purged only after its retention', async () => {
    const tab = await db.createTab({ mode: 'onu', recipientName: 'Ana', recipientEmail: 'ana@example.com' })
    await db.addAttachments(tab.id, [{ key: 'uploads/bbbbbbbbbbbbbbbb.png' }])
    const visible = async () => (await db.listTabSummaries()).some(s => s.tab.id === tab.id)

    await db.softDeleteTab(tab.id)
    expect(await visible()).toBe(false)
    expect(await db.getTabDetail(tab.id)).toBeNull()
    expect(await db.getTabByToken(tab.token)).toBeNull()      // the pay link stops working
    await db.purgeExpiredTabs()
    expect(await db.listAttachments(tab.id)).toHaveLength(1)  // still within retention

    await db.restoreTab(tab.id)
    expect(await visible()).toBe(true)

    await db.softDeleteTab(tab.id)
    const longAgo = new Date(Date.now() - db.DELETED_TAB_RETENTION_MS - 1000).toISOString()
    await (await getDriver()).update('Tabs', 'id', tab.id, { deletedAt: longAgo })
    await db.purgeExpiredTabs()
    expect(await db.getTab(tab.id)).toBeNull()
    expect(await db.listAttachments(tab.id)).toEqual([])
  })
})
