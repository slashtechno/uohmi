'use client'
import pLimit from 'p-limit'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ParsedReceipt } from '@/lib/receipt-parser'

// Browser side of uploads: each file goes straight to storage once (POST /api/uploads → PUT), and is
// optionally read by POST /api/receipts/parse. The tab records keys only when the files are attached.

export type Upload = {
  id: string
  name: string
  type: string
  /** Local object URL for images, so thumbnails don't wait on storage. */
  previewUrl?: string
  status: 'uploading' | 'parsing' | 'done' | 'error'
  key?: string
  sha256?: string
  parsed?: ParsedReceipt
  /** Set when this receipt seems to be on a tab already. */
  duplicate?: string
  error?: string
}

async function errorMessage(res: Response, fallback: string) {
  return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? fallback
}

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

const postJson = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** Uploads the file. Unless it's going to be read (which checks for duplicates itself), also checks its hash. */
async function uploadFile(file: File, hash: string, willParse: boolean) {
  const presign = await postJson('/api/uploads', { mediaType: file.type, sha256: willParse ? undefined : hash })
  if (!presign.ok) throw new Error(await errorMessage(presign, 'Could not start the upload.'))
  const { key, uploadUrl, duplicate } = await presign.json() as { key: string; uploadUrl: string; duplicate?: string }
  const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
  if (!put.ok) throw new Error('Upload failed.')
  return { key, duplicate }
}

async function parseUpload(key: string, hash: string): Promise<ParsedReceipt> {
  const res = await postJson('/api/receipts/parse', { key, sha256: hash })
  if (!res.ok) throw new Error(await errorMessage(res, 'Could not read this receipt.'))
  return res.json()
}

export function useUploads({ parse, onParsed }: { parse: boolean; onParsed?: (parsed: ParsedReceipt, upload: Upload) => void }) {
  const [uploads, setUploads] = useState<Upload[]>([])
  // Parsing is slow and rate-limited upstream, so only a few files are in flight at once.
  const [limit] = useState(() => pLimit(3))
  // Removed while still queued: skipped when their turn comes.
  const removed = useRef(new Set<string>())
  const onParsedRef = useRef(onParsed)
  useEffect(() => { onParsedRef.current = onParsed })

  const patch = useCallback((id: string, p: Partial<Upload>) =>
    setUploads(prev => prev.map(u => (u.id === id ? { ...u, ...p } : u))), [])

  const process = useCallback(async (upload: Upload, file: File) => {
    if (removed.current.has(upload.id)) return
    let key: string | undefined
    try {
      const hash = await sha256(file)
      const uploaded = await uploadFile(file, hash, parse)
      key = uploaded.key
      if (!parse) {
        patch(upload.id, { key, sha256: hash, duplicate: uploaded.duplicate, status: 'done' })
        return
      }
      patch(upload.id, { key, sha256: hash, status: 'parsing' })
      const parsed = await parseUpload(key, hash)
      patch(upload.id, { parsed, status: 'done' })
      onParsedRef.current?.(parsed, { ...upload, key, sha256: hash, parsed, status: 'done' })
    } catch (e) {
      // A failed parse still leaves an uploaded file that can be attached.
      patch(upload.id, { key, status: 'error', error: e instanceof Error ? e.message : 'Failed.' })
    }
  }, [parse, patch])

  const add = useCallback((files: File[]) => {
    const added = files.map(file => ({
      file,
      upload: {
        id: crypto.randomUUID(),
        name: file.name,
        type: file.type,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
        status: 'uploading' as const,
      },
    }))
    setUploads(prev => [...prev, ...added.map(a => a.upload)])
    for (const { upload, file } of added) void limit(() => process(upload, file))
  }, [limit, process])

  const remove = useCallback((id: string) => setUploads(prev => {
    const gone = prev.find(u => u.id === id)
    if (gone?.previewUrl) URL.revokeObjectURL(gone.previewUrl)
    removed.current.add(id)
    return prev.filter(u => u.id !== id)
  }), [])

  const reset = useCallback(() => setUploads(prev => {
    prev.forEach(u => {
      if (u.previewUrl) URL.revokeObjectURL(u.previewUrl)
      removed.current.add(u.id)
    })
    return []
  }), [])

  const busy = uploads.some(u => u.status === 'uploading' || u.status === 'parsing')
  /** Uploaded files, ready to attach, with what's known about them for later duplicate checks. */
  const ready = uploads.filter(u => u.key && u.status !== 'uploading' && u.status !== 'parsing').map(u => ({
    key: u.key!,
    name: u.name,
    sha256: u.sha256,
    purchasedOn: u.parsed?.date,
    totalCents: u.parsed?.totalCents,
  }))

  return { uploads, add, remove, reset, busy, ready }
}
