'use client'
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
  parsed?: ParsedReceipt
  error?: string
}

async function errorMessage(res: Response, fallback: string) {
  return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? fallback
}

async function uploadFile(file: File): Promise<string> {
  const presign = await fetch('/api/uploads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mediaType: file.type }),
  })
  if (!presign.ok) throw new Error(await errorMessage(presign, 'Could not start the upload.'))
  const { key, uploadUrl } = await presign.json() as { key: string; uploadUrl: string }
  const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file })
  if (!put.ok) throw new Error('Upload failed.')
  return key
}

async function parseUpload(key: string): Promise<ParsedReceipt> {
  const res = await fetch('/api/receipts/parse', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Could not read this receipt.'))
  return res.json()
}

// Parsing is slow and rate-limited upstream, so only a few files are in flight at once.
const CONCURRENCY = 3

export function useUploads({ parse, onParsed }: { parse: boolean; onParsed?: (parsed: ParsedReceipt, upload: Upload) => void }) {
  const [uploads, setUploads] = useState<Upload[]>([])
  const queue = useRef<{ upload: Upload; file: File }[]>([])
  const active = useRef(0)
  const onParsedRef = useRef(onParsed)
  useEffect(() => { onParsedRef.current = onParsed })

  const patch = useCallback((id: string, p: Partial<Upload>) =>
    setUploads(prev => prev.map(u => (u.id === id ? { ...u, ...p } : u))), [])

  // Workers drain the shared queue; up to CONCURRENCY run at once.
  const drain = useCallback(async () => {
    for (let job = queue.current.shift(); job; job = queue.current.shift()) {
      const { upload, file } = job
      let key: string | undefined
      try {
        key = await uploadFile(file)
        if (!parse) {
          patch(upload.id, { key, status: 'done' })
          continue
        }
        patch(upload.id, { key, status: 'parsing' })
        const parsed = await parseUpload(key)
        patch(upload.id, { parsed, status: 'done' })
        onParsedRef.current?.(parsed, { ...upload, key, parsed, status: 'done' })
      } catch (e) {
        // A failed parse still leaves an uploaded file that can be attached.
        patch(upload.id, { key, status: 'error', error: e instanceof Error ? e.message : 'Failed.' })
      }
    }
  }, [parse, patch])

  const add = useCallback((files: File[]) => {
    const added = files.map(file => ({
      upload: {
        id: crypto.randomUUID(),
        name: file.name,
        type: file.type,
        previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
        status: 'uploading' as const,
      },
      file,
    }))
    setUploads(prev => [...prev, ...added.map(a => a.upload)])
    queue.current.push(...added)
    const workers = Math.min(CONCURRENCY - active.current, added.length)
    for (let i = 0; i < workers; i++) {
      active.current++
      drain().finally(() => { active.current-- })
    }
  }, [drain])

  const remove = useCallback((id: string) => setUploads(prev => {
    const gone = prev.find(u => u.id === id)
    if (gone?.previewUrl) URL.revokeObjectURL(gone.previewUrl)
    queue.current = queue.current.filter(q => q.upload.id !== id)
    return prev.filter(u => u.id !== id)
  }), [])

  const reset = useCallback(() => setUploads(prev => {
    prev.forEach(u => u.previewUrl && URL.revokeObjectURL(u.previewUrl))
    queue.current = []
    return []
  }), [])

  const busy = uploads.some(u => u.status === 'uploading' || u.status === 'parsing')
  /** Uploaded files, ready to attach. */
  const ready = uploads.filter(u => u.key && u.status !== 'uploading' && u.status !== 'parsing').map(u => ({ key: u.key!, name: u.name }))

  return { uploads, add, remove, reset, busy, ready }
}
