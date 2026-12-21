import type { Driver, Filter, Row, StoredFile } from './driver'
import type { Table } from './schema'

// Client for gsdb's /api/v1 (the self-hosted Google Sheets proxy; spec in ../gsdb/docs/api.md).
export function gsdbDriver(config: { url: string; appId: string; apiKey: string }): Driver {
  const base = `${config.url.replace(/\/$/, '')}/api/v1/${config.appId}`
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` }
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

  // 429 means nothing was written, so anything retries it. 502 means a write may have landed, which
  // is still safe to retry here: inserts are upserts on id, and PATCH/DELETE by filter are idempotent.
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${base}${path}`, {
        method, headers, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body),
      })
      if (res.ok) return res.json() as Promise<T>
      if ((res.status !== 429 && res.status !== 502) || attempt >= 3) {
        const detail = await res.text().catch(() => '')
        const hint = detail.includes('unknown_columns') ? ' (run `bun run migrate`)' : ''
        throw new Error(`gsdb ${method} ${path} → ${res.status} ${detail.slice(0, 300)}${hint}`)
      }
      // Capped: gsdb has already retried Google for ~10s, and a page shouldn't hang for minutes.
      const retryAfter = Math.min(Number(res.headers.get('retry-after')) || 0, 3)
      await sleep(retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt)
    }
  }

  const rowsPath = (table: Table, field?: string, value?: string) =>
    `/tables/${table}/rows${field ? `?${new URLSearchParams({ [field]: value ?? '' })}` : ''}`
  const rows = async (path: string) => (await call<{ rows: Row[] }>('GET', path)).rows
  const fileKey = (key: string) => `/files/${key.split('/').map(encodeURIComponent).join('/')}`

  async function downloadUrl(key: string): Promise<string | null> {
    try {
      return (await call<{ url: string }>('GET', fileKey(key))).url
    } catch (e) {
      if (!String(e).includes('→ 404')) console.error(e)
      return null
    }
  }

  return {
    all: table => rows(rowsPath(table)),
    where: (table, field, value) => rows(rowsPath(table, field, value)),
    async readMany<T extends Table>(reads: Record<T, Filter>) {
      const tables = Object.fromEntries((Object.entries(reads) as [T, Filter][]).map(([table, f]) =>
        [table, f ? { where: { [f.field]: f.value } } : {}]))
      const res = await call<{ tables: Record<T, { rows: Row[] }> }>('POST', '/query', { tables })
      return Object.fromEntries((Object.keys(reads) as T[]).map(t => [t, res.tables[t].rows])) as Record<T, Row[]>
    },
    async insert(table, newRows) {
      if (newRows.length === 0) return
      // Keyed on id so a retry after a 502 can't insert the same row twice.
      await call('POST', `/tables/${table}/rows`, { rows: newRows, key: 'id' })
    },
    async update(table, field, value, patch) {
      await call('PATCH', rowsPath(table, field, value), patch)
    },
    async remove(table, field, value) {
      await call('DELETE', rowsPath(table, field, value))
    },

    async presignUpload(key) {
      // No content_type: a signed one must match the browser's header exactly (image/jpg vs image/jpeg).
      return (await call<{ url: string }>('POST', '/uploads', { key })).url
    },
    downloadUrl,
    // Storage can lag a second or two behind a fresh upload, so retry for about five seconds.
    async read(key) {
      for (let attempt = 0; attempt < 5; attempt++) {
        if (attempt > 0) await sleep(500 * attempt)
        const url = await downloadUrl(key)
        if (!url) continue
        const res = await fetch(url, { cache: 'no-store' }).catch(() => null)
        if (res?.ok) return res.arrayBuffer()
      }
      return null
    },
    async deleteFile(key) {
      await call('DELETE', fileKey(key))
    },
    async listFiles() {
      const files: StoredFile[] = []
      let cursor: string | null = null
      do {
        const query: string = cursor ? `?${new URLSearchParams({ cursor })}` : ''
        const page = await call<{ files: { key: string; last_modified: string }[]; next_cursor: string | null }>('GET', `/files${query}`)
        files.push(...page.files.map(f => ({ key: f.key, lastModified: Date.parse(f.last_modified) || 0 })))
        cursor = page.next_cursor
      } while (cursor)
      return files
    },
  }
}
