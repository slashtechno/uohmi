#!/usr/bin/env bun
// Brings the gsdb sheet in line with src/lib/db/schema.ts. Prints the plan; changes nothing without --apply.
//
//   bun run migrate                           # dry run
//   bun run migrate --apply                   # add missing tables/columns, set column types, copy legacy receipt keys into Files
//   bun run migrate --apply --rename-tone     # also rewrite mode "defraymi"/"spotmi"/"onmi" to "onu"
//   bun run migrate --apply --drop-legacy     # also delete Tabs.receiptFileKeys, once every key is in Files
//
// PUT /tables/{table} only adds columns or changes their types; it never removes anything.
import { nanoid } from 'nanoid'
import { DEFAULT_TONE } from '../src/lib/branding'
import { COLUMN_TYPES, TABLES, type Table } from '../src/lib/db/schema'

const args = new Set(process.argv.slice(2))
const apply = args.has('--apply')
const LEGACY_TONES = ['defraymi', 'spotmi', 'onmi']

const { GSDB_URL, GSDB_APP_ID, GSDB_API_KEY } = process.env
if (!GSDB_URL || GSDB_URL === 'local' || !GSDB_APP_ID || !GSDB_API_KEY) {
  console.log('No gsdb configured (the local driver needs no migration).')
  process.exit(0)
}
const base = `${GSDB_URL.replace(/\/$/, '')}/api/v1/${GSDB_APP_ID}`

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${GSDB_API_KEY}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${await res.text()}`)
  return res.json() as Promise<T>
}

let changes = 0
async function step(description: string, run: () => Promise<unknown>) {
  changes++
  console.log(`${apply ? '→' : '[dry run]'} ${description}`)
  if (apply) await run()
}

type Column = { name: string; type: string }
const { tables } = await call<{ tables: { name: string; columns: Column[] }[] }>('GET', '/tables')
const current = new Map(tables.map(t => [t.name, new Map(t.columns.map(c => [c.name, c.type]))]))

for (const [table, names] of Object.entries(TABLES) as [Table, readonly string[]][]) {
  const have = current.get(table)
  const types = COLUMN_TYPES[table] ?? {}
  const missing = names.filter(n => !have?.has(n))
  const retype = Object.entries(types).filter(([n, type]) => have?.has(n) && have.get(n) !== type).map(([n]) => n)
  if (have && missing.length === 0 && retype.length === 0) continue
  const what = [
    !have && 'create',
    missing.length > 0 && `add ${missing.join(', ')}`,
    retype.length > 0 && `type ${retype.map(n => `${n} as ${types[n]}`).join(', ')}`,
  ].filter(Boolean).join('; ')
  const columns = names.map(name => (types[name] ? { name, type: types[name] } : name))
  await step(`${table}: ${what}`, () => call('PUT', `/tables/${table}`, { columns }))
}

// Receipt keys used to live in a JSON array on each tab; each is now a Files row.
const tabs = (await call<{ rows: Record<string, unknown>[] }>('GET', '/tables/Tabs/rows')).rows
const legacyKeys = (tab: Record<string, unknown>): string[] => {
  const raw = tab.receiptFileKeys
  if (typeof raw !== 'string' || !raw) return []
  try { return JSON.parse(raw) } catch { return [raw] }
}
const filesRows = current.has('Files') ? (await call<{ rows: { key: string }[] }>('GET', '/tables/Files/rows')).rows : []
const known = new Set(filesRows.map(f => f.key))
const copies = tabs.flatMap(tab => legacyKeys(tab).filter(k => !known.has(k)).map(key => (
  { id: nanoid(10), tabId: String(tab.id), key, name: '', createdAt: String(tab.createdAt) }
)))
if (copies.length > 0) {
  // Keyed on the file key, so running this twice can't copy a key twice.
  await step(`copy ${copies.length} receipt key(s) from Tabs.receiptFileKeys into Files`,
    () => call('POST', '/tables/Files/rows', { rows: copies, key: 'key', on_conflict: 'ignore' }))
}

if (args.has('--rename-tone')) {
  for (const legacy of LEGACY_TONES) {
    const count = tabs.filter(t => t.mode === legacy).length
    if (count > 0) await step(`rename mode "${legacy}" → "${DEFAULT_TONE}" on ${count} tab(s)`,
      () => call('PATCH', `/tables/Tabs/rows?mode=${legacy}`, { mode: DEFAULT_TONE }))
  }
}

if (args.has('--drop-legacy') && current.get('Tabs')?.has('receiptFileKeys')) {
  if (copies.length > 0 && !apply) {
    console.log('[dry run] would delete Tabs.receiptFileKeys after the copy above')
  } else {
    const copied = new Set((await call<{ rows: { key: string }[] }>('GET', '/tables/Files/rows')).rows.map(f => f.key))
    const missing = tabs.flatMap(legacyKeys).filter(k => !copied.has(k))
    if (missing.length > 0) throw new Error(`Not deleting receiptFileKeys: ${missing.length} key(s) are not in Files yet`)
    await step('delete column Tabs.receiptFileKeys', () => call('DELETE', '/tables/Tabs/columns/receiptFileKeys'))
  }
}

console.log(changes === 0 ? 'Schema is up to date.' : apply ? 'Done.' : 'Run again with --apply to make these changes.')
