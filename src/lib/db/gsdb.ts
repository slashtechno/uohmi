import type { Driver, Row, StoredFile } from './driver'
import type { Table } from './schema'

// Client for GSDB's frozen /api/v1 surface (the self-hosted Google Sheets proxy; see ../gsdb).
export function gsdbDriver(config: { url: string; appId: string; apiKey: string }): Driver {
  const base = `${config.url.replace(/\/$/, '')}/api/v1/${config.appId}`
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` }
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

  // 429 means the request was refused, so any method may retry it. 502 is an upstream Sheets
  // failure that GSDB documents as safe to retry, but only reads retry it: a write may have landed.
  async function call(method: string, path: string, body?: unknown): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${base}${path}`, {
        method, headers, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body),
      })
      if (res.ok) return res.status === 204 ? null : res.json()
      const retryable = res.status === 429 || (res.status === 502 && method === 'GET')
      if (!retryable || attempt >= 3) {
        const detail = await res.text().catch(() => '')
        throw new Error(`gsdb ${method} ${path} → ${res.status} ${detail.slice(0, 200)}`)
      }
      const retryAfter = Number(res.headers.get('retry-after'))
      await sleep(retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt)
    }
  }

  const rows = async (path: string) => {
    const data = await call('GET', path)
    if (!Array.isArray(data)) throw new Error(`gsdb GET ${path}: expected an array`)
    return data as Row[]
  }
  const by = (table: Table, field: string, value: string) => `/${table}/by/${field}/${encodeURIComponent(value)}`

  // GSDB silently drops fields that have no column, which would lose data (or worse, a mode).
  // Check every write against the sheet's headers; refetch once in case a migration just ran.
  const columns = new Map<Table, Set<string>>()
  async function assertColumns(table: Table, fields: string[]) {
    for (let fresh = false; ; fresh = true) {
      if (fresh || !columns.has(table)) {
        const { columns: cols } = await call('GET', `/${table}/schema`) as { columns: string[] }
        columns.set(table, new Set(cols))
      }
      const missing = fields.filter(f => !columns.get(table)!.has(f))
      if (missing.length === 0) return
      if (fresh) throw new Error(`gsdb: ${table} has no column ${missing.join(', ')}; run \`bun run migrate\``)
    }
  }

  async function fileUrl(path: string): Promise<string | null> {
    try {
      const { url } = await call(path.endsWith('/presign') ? 'POST' : 'GET', path) as { url: string }
      return url
    } catch (e) {
      console.error(e)
      return null
    }
  }
  const fileKey = (key: string) => `/files/${key.split('/').map(encodeURIComponent).join('/')}`

  return {
    all: table => rows(`/${table}`),
    where: (table, field, value) => rows(by(table, field, value)),
    async insert(table, newRows) {
      if (newRows.length === 0) return
      await assertColumns(table, [...new Set(newRows.flatMap(Object.keys))])
      await call('POST', `/${table}/batch`, newRows)
    },
    async update(table, field, value, patch) {
      await assertColumns(table, Object.keys(patch))
      await call('PATCH', by(table, field, value), patch)
    },
    async remove(table, field, value) {
      await call('DELETE', by(table, field, value))
    },

    async presignUpload(key) {
      const url = await fileUrl(`${fileKey(key)}/presign`)
      if (!url) throw new Error(`gsdb: could not presign upload for ${key}`)
      return url
    },
    downloadUrl: key => fileUrl(fileKey(key)),
    // Storage can lag a second or two behind a fresh upload, so retry for about five seconds.
    async read(key) {
      for (let attempt = 0; attempt < 5; attempt++) {
        if (attempt > 0) await sleep(500 * attempt)
        const url = await fileUrl(fileKey(key))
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
      let startAfter: string | undefined
      do {
        const query = startAfter ? `?start_after=${encodeURIComponent(startAfter)}` : ''
        const page = await call('GET', `/files${query}`) as {
          files: { key: string; last_modified?: string }[]; truncated: boolean; next_start_after?: string
        }
        files.push(...page.files.map(f => ({ key: f.key, lastModified: Date.parse(f.last_modified ?? '') || 0 })))
        startAfter = page.truncated ? page.next_start_after : undefined
      } while (startAfter)
      return files
    },
  }
}
