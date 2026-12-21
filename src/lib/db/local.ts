import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Driver, Filter, Row } from './driver'
import { TABLES, type Table } from './schema'

// Local development driver: tables in .data/db.json, files in .data/files/. Uploads go through
// /api/dev-storage, which stands in for the presigned storage URLs GSDB hands out.
const ROOT = path.join(process.cwd(), '.data')
const DB_FILE = path.join(ROOT, 'db.json')
const FILES = path.join(ROOT, 'files')

type Db = Record<Table, Row[]>

/** Resolves a storage key inside .data/files, refusing anything that would escape it. */
export function localFilePath(key: string): string {
  const resolved = path.resolve(FILES, key)
  if (!resolved.startsWith(FILES + path.sep)) throw new Error(`invalid file key ${key}`)
  return resolved
}

export function localDriver(): Driver {
  // Serializes read-modify-write cycles so concurrent requests in the dev server don't lose writes.
  let queue: Promise<unknown> = Promise.resolve()
  const locked = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn)
    queue = run.catch(() => {})
    return run
  }

  async function load(): Promise<Db> {
    const raw = await readFile(DB_FILE, 'utf8').catch(() => '{}')
    const db = JSON.parse(raw) as Partial<Db>
    return Object.fromEntries(Object.keys(TABLES).map(t => [t, db[t as Table] ?? []])) as Db
  }
  async function save(db: Db) {
    await mkdir(ROOT, { recursive: true })
    await writeFile(DB_FILE, JSON.stringify(db, null, 2))
  }
  const matches = (field: string, value: string) => (r: Row) => String(r[field] ?? '') === value
  const fileUrl = (key: string) => `/api/dev-storage/${key}`

  return {
    all: async table => (await load())[table],
    where: async (table, field, value) => (await load())[table].filter(matches(field, value)),
    async readMany<T extends Table>(reads: Record<T, Filter>) {
      const db = await load()
      const entries = (Object.entries(reads) as [T, Filter][]).map(([table, f]) =>
        [table, f ? db[table].filter(matches(f.field, f.value)) : db[table]])
      return Object.fromEntries(entries) as Record<T, Row[]>
    },
    insert: (table, rows) => locked(async () => {
      const db = await load()
      db[table].push(...rows)
      await save(db)
    }),
    update: (table, field, value, patch) => locked(async () => {
      const db = await load()
      db[table] = db[table].map(r => (matches(field, value)(r) ? { ...r, ...patch } : r))
      await save(db)
    }),
    remove: (table, field, value) => locked(async () => {
      const db = await load()
      db[table] = db[table].filter(r => !matches(field, value)(r))
      await save(db)
    }),

    presignUpload: async key => fileUrl(key),
    downloadUrl: async key => fileUrl(key),
    async read(key) {
      const buf = await readFile(localFilePath(key)).catch(() => null)
      return buf ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer : null
    },
    async deleteFile(key) {
      await rm(localFilePath(key), { force: true })
    },
    async listFiles() {
      const entries = await readdir(FILES, { recursive: true, withFileTypes: true }).catch(() => [])
      return Promise.all(entries.filter(e => e.isFile()).map(async e => {
        const full = path.join(e.parentPath, e.name)
        return { key: path.relative(FILES, full).split(path.sep).join('/'), lastModified: (await stat(full)).mtimeMs }
      }))
    },
  }
}
