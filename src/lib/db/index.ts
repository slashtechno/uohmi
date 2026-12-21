import { nanoid } from 'nanoid'
import { DEFAULT_TONE, isMemo, type Mode } from '../branding'
import { UNREFERENCED_MAX_AGE_MS } from '../files'
import { getDriver } from './driver'
import {
  fileRow, itemRow, parseRows, paymentRow, tabRow,
  type Attachment, type Item, type Payment, type PaymentMethod, type Tab, type TabStatus,
} from './schema'

export type { Attachment, Item, Payment, PaymentMethod, Tab, TabStatus } from './schema'
export { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, TAB_STATUSES } from './schema'

// Rows come back in insertion order (both drivers append), which is the order things happened.
const now = () => new Date().toISOString()

// ── Tabs ────────────────────────────────────────────────────────────────────

export async function listTabs(): Promise<Tab[]> {
  return parseRows('Tabs', tabRow, await (await getDriver()).all('Tabs')).reverse()
}

export async function getTab(id: string): Promise<Tab | null> {
  const rows = await (await getDriver()).where('Tabs', 'id', id)
  return parseRows('Tabs', tabRow, rows)[0] ?? null
}

/** The payer's view of a tab. Memos have no pay link, so their token resolves to nothing. */
export async function getTabByToken(token: string): Promise<Tab | null> {
  if (!token) return null
  const rows = await (await getDriver()).where('Tabs', 'token', token)
  const tab = parseRows('Tabs', tabRow, rows)[0]
  return tab && !isMemo(tab.mode) ? tab : null
}

export interface NewTab {
  mode: Mode
  title?: string
  recipientName?: string
  recipientEmail?: string
  notes?: string
}

export async function createTab(input: NewTab): Promise<Tab> {
  const tab: Tab = {
    id: nanoid(10),
    token: nanoid(16),
    status: 'OPEN',
    createdAt: now(),
    closedAt: undefined,
    ...input,
    mode: input.mode ?? DEFAULT_TONE,
  }
  await (await getDriver()).insert('Tabs', [tab])
  return tab
}

type TabPatch = Partial<Pick<Tab, 'title' | 'recipientName' | 'recipientEmail' | 'notes' | 'mode'>>

export async function updateTab(id: string, patch: TabPatch) {
  // Blank strings clear a cell; undefined would leave the old value in place.
  const cells = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? '']))
  await (await getDriver()).update('Tabs', 'id', id, cells)
}

export async function setTabStatus(id: string, status: TabStatus) {
  await (await getDriver()).update('Tabs', 'id', id, { status, closedAt: status === 'OPEN' ? '' : now() })
}

export async function rotateToken(id: string): Promise<string> {
  const token = nanoid(16)
  await (await getDriver()).update('Tabs', 'id', id, { token })
  return token
}

/** Deletes a tab with its items, payments and attachments (rows and stored files). */
export async function deleteTab(id: string) {
  const driver = await getDriver()
  const attachments = await listAttachments(id)
  await Promise.all([
    driver.remove('Items', 'tabId', id),
    driver.remove('Payments', 'tabId', id),
    driver.remove('Files', 'tabId', id),
  ])
  await driver.remove('Tabs', 'id', id)
  await Promise.all(attachments.map(a => driver.deleteFile(a.key).catch(console.error)))
}

/** Moves everything on `sourceId` onto `targetId`, then deletes the source tab. */
export async function mergeTab(sourceId: string, targetId: string) {
  const driver = await getDriver()
  await Promise.all((['Items', 'Payments', 'Files'] as const).map(t => driver.update(t, 'tabId', sourceId, { tabId: targetId })))
  await driver.remove('Tabs', 'id', sourceId)
}

// ── Items ───────────────────────────────────────────────────────────────────

export interface NewItem { description: string; amountCents: number }

export async function addItems(tabId: string, items: NewItem[]) {
  const createdAt = now()
  const rows: Item[] = items.map(item => ({ id: nanoid(10), tabId, ...item, createdAt }))
  await (await getDriver()).insert('Items', rows)
}

export async function updateItem(id: string, patch: Partial<NewItem>) {
  await (await getDriver()).update('Items', 'id', id, patch)
}

export async function deleteItem(id: string) {
  await (await getDriver()).remove('Items', 'id', id)
}

// ── Payments ────────────────────────────────────────────────────────────────

export async function addPayment(p: { tabId: string; amountCents: number; method: PaymentMethod; confirmed: boolean; senderNote?: string }) {
  await (await getDriver()).insert('Payments', [{
    id: nanoid(10), createdAt: now(), ...p, confirmed: p.confirmed ? 'TRUE' : 'FALSE',
  }])
}

export async function confirmPayment(id: string) {
  await (await getDriver()).update('Payments', 'id', id, { confirmed: 'TRUE' })
}

export async function deletePayment(id: string) {
  await (await getDriver()).remove('Payments', 'id', id)
}

// ── Attachments ─────────────────────────────────────────────────────────────

export async function listAttachments(tabId: string): Promise<Attachment[]> {
  return parseRows('Files', fileRow, await (await getDriver()).where('Files', 'tabId', tabId))
}

export async function addAttachments(tabId: string, files: { key: string; name?: string }[]) {
  const createdAt = now()
  await (await getDriver()).insert('Files', files.map(f => ({ id: nanoid(10), tabId, key: f.key, name: f.name ?? '', createdAt })))
}

export async function removeAttachment(key: string) {
  const driver = await getDriver()
  await driver.remove('Files', 'key', key)
  await driver.deleteFile(key)
}

// ── Files in storage ────────────────────────────────────────────────────────

export async function deleteStoredFile(key: string) {
  await (await getDriver()).deleteFile(key)
}

/**
 * Stored files no tab points at. `abandoned` are uploads past the grace period (safe to sweep);
 * `orphaned` are older `receipts/` files with no row, shown on the dashboard for a manual decision.
 */
export async function findUnreferencedFiles() {
  const driver = await getDriver()
  const [files, rows] = await Promise.all([driver.listFiles(), driver.all('Files')])
  const referenced = new Set(parseRows('Files', fileRow, rows).map(f => f.key))
  const cutoff = Date.now() - UNREFERENCED_MAX_AGE_MS
  const unreferenced = files.filter(f => !referenced.has(f.key))
  return {
    abandoned: unreferenced.filter(f => /^(uploads|staging)\//.test(f.key) && f.lastModified < cutoff).map(f => f.key),
    orphaned: unreferenced.filter(f => f.key.startsWith('receipts/')).map(f => f.key),
  }
}

export async function sweepAbandonedUploads() {
  const { abandoned } = await findUnreferencedFiles()
  await Promise.all(abandoned.map(deleteStoredFile))
}

// ── Aggregates ──────────────────────────────────────────────────────────────

export interface Totals {
  total: number
  /** Confirmed payments. */
  paid: number
  balance: number
  pendingPayments: number
}

export function computeTotals(items: Pick<Item, 'amountCents'>[], payments: Pick<Payment, 'amountCents' | 'confirmed'>[]): Totals {
  const total = items.reduce((s, i) => s + i.amountCents, 0)
  const paid = payments.filter(p => p.confirmed).reduce((s, p) => s + p.amountCents, 0)
  return { total, paid, balance: total - paid, pendingPayments: payments.filter(p => !p.confirmed).length }
}

export interface TabDetail extends Totals {
  tab: Tab
  items: Item[]
  payments: Payment[]
  attachments: Attachment[]
}

export async function getTabDetail(id: string): Promise<TabDetail | null> {
  const driver = await getDriver()
  const [tab, items, payments, attachments] = await Promise.all([
    getTab(id),
    driver.where('Items', 'tabId', id).then(r => parseRows('Items', itemRow, r)),
    driver.where('Payments', 'tabId', id).then(r => parseRows('Payments', paymentRow, r)),
    listAttachments(id),
  ])
  if (!tab) return null
  return { tab, items, payments, attachments, ...computeTotals(items, payments) }
}

export interface TabSummary extends Totals {
  tab: Tab
  itemCount: number
}

/** Every tab with its totals, newest first, from one read of each table. */
export async function listTabSummaries(): Promise<TabSummary[]> {
  const driver = await getDriver()
  const [tabs, items, payments] = await Promise.all([
    listTabs(),
    driver.all('Items').then(r => parseRows('Items', itemRow, r)),
    driver.all('Payments').then(r => parseRows('Payments', paymentRow, r)),
  ])
  const group = <T extends { tabId: string }>(rows: T[]) => Map.groupBy(rows, r => r.tabId)
  const itemsByTab = group(items)
  const paymentsByTab = group(payments)
  return tabs.map(tab => {
    const tabItems = itemsByTab.get(tab.id) ?? []
    return { tab, itemCount: tabItems.length, ...computeTotals(tabItems, paymentsByTab.get(tab.id) ?? []) }
  })
}
