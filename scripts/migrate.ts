#!/usr/bin/env bun
// Brings the GSDB sheet in line with src/lib/db/schema.ts. Prints the plan; changes nothing without --apply.
//
//   bun run migrate                      # dry run
//   bun run migrate --apply              # create missing tables/columns, copy legacy receipt keys into Files
//   bun run migrate --apply --rename-tone   # also rewrite mode "defraymi"/"spotmi" rows to "onmi"
//   bun run migrate --apply --drop-legacy   # also delete Tabs.receiptFileKeys (after a successful copy)
//
// Only additive calls are used (POST /tables, POST /{table}/schema/{column}); never PUT /schema,
// which deletes columns missing from the request.
import { nanoid } from 'nanoid'
import { DEFAULT_TONE } from '../src/lib/branding'
import { TABLES, type Table } from '../src/lib/db/schema'

const args = new Set(process.argv.slice(2))
const apply = args.has('--apply')
const LEGACY_TONES = ['defraymi', 'spotmi']

const { GSDB_URL, GSDB_APP_ID, GSDB_API_KEY } = process.env
if (!GSDB_URL || GSDB_URL === 'local' || !GSDB_APP_ID || !GSDB_API_KEY) {
  console.log('No GSDB configured (the local driver needs no migration).')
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

const { tables } = await call<{ tables: string[] }>('GET', '/tables')

for (const [table, columns] of Object.entries(TABLES) as [Table, readonly string[]][]) {
  const exists = tables.includes(table)
  if (!exists) await step(`create table ${table}`, () => call('POST', '/tables', { table }))
  const current = exists ? (await call<{ columns: string[] }>('GET', `/${table}/schema`)).columns : []
  for (const column of columns.filter(c => !current.includes(c))) {
    await step(`add column ${table}.${column}`, () => call('POST', `/${table}/schema/${column}`))
  }
}

// Receipt keys used to live in a JSON array on each tab; each is now a Files row.
const tabs = await call<Record<string, unknown>[]>('GET', '/Tabs')
const existingFiles = tables.includes('Files') ? await call<{ key: string }[]>('GET', '/Files') : []
const known = new Set(existingFiles.map(f => f.key))
const legacyRows = tabs.flatMap(tab => {
  const raw = tab.receiptFileKeys
  if (typeof raw !== 'string' || !raw) return []
  let keys: string[]
  try { keys = JSON.parse(raw) } catch { keys = [raw] }
  return keys.filter(k => !known.has(k)).map(key => ({ id: nanoid(10), tabId: String(tab.id), key, name: '', createdAt: String(tab.createdAt) }))
})
if (legacyRows.length > 0) {
  await step(`copy ${legacyRows.length} receipt key(s) from Tabs.receiptFileKeys into Files`, () => call('POST', '/Files/batch', legacyRows))
}

if (args.has('--rename-tone')) {
  for (const legacy of LEGACY_TONES) {
    const count = tabs.filter(t => t.mode === legacy).length
    if (count > 0) await step(`rename mode "${legacy}" → "${DEFAULT_TONE}" on ${count} tab(s)`, () => call('PATCH', `/Tabs/by/mode/${legacy}`, { mode: DEFAULT_TONE }))
  }
}

if (args.has('--drop-legacy') && tabs.some(t => 'receiptFileKeys' in t)) {
  if (legacyRows.length > 0 && !apply) {
    console.log('[dry run] would drop Tabs.receiptFileKeys after the copy above')
  } else {
    const files = await call<{ key: string }[]>('GET', '/Files')
    const copied = new Set(files.map(f => f.key))
    const missing = tabs.flatMap(t => {
      try { return JSON.parse(String(t.receiptFileKeys || '[]')) as string[] } catch { return [String(t.receiptFileKeys)] }
    }).filter(k => !copied.has(k))
    if (missing.length > 0) throw new Error(`Not dropping receiptFileKeys: ${missing.length} key(s) are not in Files yet`)
    await step('delete column Tabs.receiptFileKeys', () => call('DELETE', '/Tabs/schema/receiptFileKeys'))
  }
}

console.log(changes === 0 ? 'Schema is up to date.' : apply ? 'Done.' : 'Run again with --apply to make these changes.')
