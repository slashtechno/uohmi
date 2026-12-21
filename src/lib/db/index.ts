import { nanoid } from 'nanoid'
import { DEFAULT_TONE, isMemo, type Mode } from '../branding'
import { UNREFERENCED_MAX_AGE_MS } from '../files'
import { tabLabel } from '../tab-rules'
import { getDriver } from './driver'
import {
  credentialRow, fileRow, housekeepingRow, itemRow, parseRows, paymentRow, tabRow, throttleRow,
  type Attachment, type Credential, type Item, type Payment, type PaymentMethod, type Tab, type TabStatus, type Throttle,
} from './schema'

export type { Attachment, Credential, Item, Payment, PaymentMethod, Tab, TabStatus } from './schema'
export { PAYMENT_METHOD_LABELS, PAYMENT_METHODS } from './schema'

// Rows come back in insertion order (both drivers append), which is the order things happened.
const now = () => new Date().toISOString()

// ── Tabs ────────────────────────────────────────────────────────────────────

export async function getTab(id: string): Promise<Tab | null> {
  const rows = await (await getDriver()).where('Tabs', 'id', id)
  return parseRows('Tabs', tabRow, rows)[0] ?? null
}

/** The payer's view of a tab. Memos have no pay link, so their token resolves to nothing. */
export async function getTabByToken(token: string): Promise<Tab | null> {
  if (!token) return null
  const rows = await (await getDriver()).where('Tabs', 'token', token)
  const tab = parseRows('Tabs', tabRow, rows)[0]
  return tab && !isMemo(tab.mode) && !tab.deletedAt ? tab : null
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
    deletedAt: undefined,
    lastRemindedAt: undefined,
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

/** How long a deleted tab can be restored before it's purged. */
export const DELETED_TAB_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

/** Hides a tab. Its rows and files stay until it's purged, so it can be restored. */
export async function softDeleteTab(id: string) {
  await (await getDriver()).update('Tabs', 'id', id, { deletedAt: now() })
}

export async function restoreTab(id: string) {
  await (await getDriver()).update('Tabs', 'id', id, { deletedAt: '' })
}

export async function markReminded(id: string) {
  await (await getDriver()).update('Tabs', 'id', id, { lastRemindedAt: now() })
}

/** Purges tabs deleted more than DELETED_TAB_RETENTION_MS ago. */
export async function purgeExpiredTabs() {
  const tabs = parseRows('Tabs', tabRow, await (await getDriver()).all('Tabs'))
  const cutoff = Date.now() - DELETED_TAB_RETENTION_MS
  for (const tab of tabs) if (tab.deletedAt && Date.parse(tab.deletedAt) < cutoff) await purgeTab(tab.id)
}

/** Deletes a tab for good, with its items, payments and attachments (rows and stored files). */
export async function purgeTab(id: string) {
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

export interface NewItem { description: string; amountCents: number; date?: string }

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
    id: nanoid(10), createdAt: now(), ...p,
  }])
}

export async function confirmPayment(id: string) {
  await (await getDriver()).update('Payments', 'id', id, { confirmed: true })
}

export async function deletePayment(id: string) {
  await (await getDriver()).remove('Payments', 'id', id)
}

// ── Attachments ─────────────────────────────────────────────────────────────

export async function listAttachments(tabId: string): Promise<Attachment[]> {
  return parseRows('Files', fileRow, await (await getDriver()).where('Files', 'tabId', tabId))
}

/** An attached file, with what's known about it for duplicate checks (see findDuplicateReceipt). */
export type NewAttachment = { key: string; name?: string } & ReceiptFingerprint

export async function addAttachments(tabId: string, files: NewAttachment[]) {
  const createdAt = now()
  await (await getDriver()).insert('Files', files.map(f => ({
    id: nanoid(10), tabId, key: f.key, name: f.name ?? '', createdAt,
    sha256: f.sha256 ?? '', purchasedOn: f.purchasedOn ?? '', totalCents: f.totalCents ?? '',
  })))
}

export interface ReceiptFingerprint { sha256?: string; purchasedOn?: string; totalCents?: number }

/**
 * A warning if a receipt seems to be on a tab already: the same file (hash), or the same purchase
 * (date and exact total; not the merchant, whose name the model may read differently each time). One
 * read; deleted tabs don't count.
 */
export async function findDuplicateReceipt(receipt: ReceiptFingerprint): Promise<string | null> {
  const rows = await (await getDriver()).readMany({ Files: null, Tabs: null })
  const tabs = new Map(parseRows('Tabs', tabRow, rows.Tabs).filter(t => !t.deletedAt).map(t => [t.id, t]))
  const match = parseRows('Files', fileRow, rows.Files).find(f => tabs.has(f.tabId) && (
    (receipt.sha256 && f.sha256 === receipt.sha256) ||
    (receipt.purchasedOn && receipt.totalCents && f.purchasedOn === receipt.purchasedOn && f.totalCents === receipt.totalCents)
  ))
  if (!match) return null
  const label = tabLabel(tabs.get(match.tabId)!)
  return receipt.sha256 && match.sha256 === receipt.sha256
    ? `This file is already attached to "${label}".`
    : `This looks like a receipt already on "${label}" (same date and total).`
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

function computeTotals(items: Pick<Item, 'amountCents'>[], payments: Pick<Payment, 'amountCents' | 'confirmed'>[]): Totals {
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
  const byTab = { field: 'tabId', value: id }
  const rows = await (await getDriver()).readMany({ Tabs: { field: 'id', value: id }, Items: byTab, Payments: byTab, Files: byTab })
  const tab = parseRows('Tabs', tabRow, rows.Tabs)[0]
  if (!tab || tab.deletedAt) return null
  const items = parseRows('Items', itemRow, rows.Items)
  const payments = parseRows('Payments', paymentRow, rows.Payments)
  return { tab, items, payments, attachments: parseRows('Files', fileRow, rows.Files), ...computeTotals(items, payments) }
}

export interface TabSummary extends Totals {
  tab: Tab
  itemCount: number
}

/** Every tab that isn't deleted, with its totals, newest first, from one read of each table. */
export async function listTabSummaries(): Promise<TabSummary[]> {
  const rows = await (await getDriver()).readMany({ Tabs: null, Items: null, Payments: null })
  const tabs = parseRows('Tabs', tabRow, rows.Tabs).reverse().filter(t => !t.deletedAt)
  const items = parseRows('Items', itemRow, rows.Items)
  const payments = parseRows('Payments', paymentRow, rows.Payments)
  const group = <T extends { tabId: string }>(rows: T[]) => Map.groupBy(rows, r => r.tabId)
  const itemsByTab = group(items)
  const paymentsByTab = group(payments)
  return tabs.map(tab => {
    const tabItems = itemsByTab.get(tab.id) ?? []
    return { tab, itemCount: tabItems.length, ...computeTotals(tabItems, paymentsByTab.get(tab.id) ?? []) }
  })
}

// ── Housekeeping ────────────────────────────────────────────────────────────

/** When each housekeeping task last started, by task name. */
export async function lastTaskRuns(): Promise<Map<string, string>> {
  const rows = parseRows('Housekeeping', housekeepingRow, await (await getDriver()).all('Housekeeping'))
  return new Map(rows.map(r => [r.id, r.lastRunAt]))
}

export async function recordTaskRun(name: string, at: string, firstRun: boolean) {
  const driver = await getDriver()
  if (firstRun) await driver.insert('Housekeeping', [{ id: name, lastRunAt: at }])
  else await driver.update('Housekeeping', 'id', name, { lastRunAt: at })
}

// ── Sign-in ─────────────────────────────────────────────────────────────────

/** Everything a sign-in attempt needs, in one read: the factors and the recorded failures. */
export async function getSignInState(): Promise<{ credentials: Credential[]; failures: Throttle[] }> {
  const rows = await (await getDriver()).readMany({ Credentials: null, Throttles: { field: 'key', value: 'login' } })
  return {
    credentials: parseRows('Credentials', credentialRow, rows.Credentials),
    failures: parseRows('Throttles', throttleRow, rows.Throttles),
  }
}

export async function recordThrottled(key: string) {
  await (await getDriver()).insert('Throttles', [{ id: nanoid(10), key, at: now() }])
}

/** Deletes every key's events once its newest is older than `maxAgeMs` (one write per key). */
export async function clearStaleThrottles(maxAgeMs: number) {
  const driver = await getDriver()
  const rows = parseRows('Throttles', throttleRow, await driver.all('Throttles'))
  const newest = new Map<string, number>()
  for (const r of rows) newest.set(r.key, Math.max(newest.get(r.key) ?? 0, Date.parse(r.at)))
  for (const [key, at] of newest) if (Date.now() - at > maxAgeMs) await driver.remove('Throttles', 'key', key)
}

export async function addCredential(credential: Omit<Credential, 'createdAt' | 'lastUsedAt'>) {
  await (await getDriver()).insert('Credentials', [{ ...credential, createdAt: now(), lastUsedAt: '' }])
}

export async function updateCredential(id: string, patch: Partial<Pick<Credential, 'counter' | 'lastUsedAt'>>) {
  await (await getDriver()).update('Credentials', 'id', id, patch)
}

export async function removeCredential(id: string) {
  await (await getDriver()).remove('Credentials', 'id', id)
}
