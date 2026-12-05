import { NextResponse } from 'next/server'
import { getFileUrl } from '@/lib/db'

// Cache presigned GET URLs per file key to avoid repeated GSDB presign calls.
// Presigned URLs typically expire in 1 hour; use a 45-minute TTL to stay safe.
const urlCache = new Map<string, { url: string; at: number }>()
const URL_TTL = 45 * 60 * 1000

async function getCachedFileUrl(fileKey: string): Promise<string | null> {
  const cached = urlCache.get(fileKey)
  if (cached && Date.now() - cached.at < URL_TTL) return cached.url
  const url = await getFileUrl(fileKey)
  if (url) urlCache.set(fileKey, { url, at: Date.now() })
  return url ?? null
}

const REDIRECT_OVER = 4_000_000
const NO_STORE = { 'Cache-Control': 'no-store' }
export const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE })

// Derive the content type from the key (we generate keys ourselves) instead of trusting storage.
const TYPE_BY_EXT: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
}

/**
 * Streams a receipt from storage. Callers must already have authorized access to `fileKey`.
 * `cacheControl` differs by caller: admin URLs are stable and immutable; payer URLs are scoped to a
 * rotatable pay token, so they must not live in shared caches past rotation.
 */
export async function serveReceipt(fileKey: string, cacheControl: string): Promise<NextResponse> {
  const contentType = TYPE_BY_EXT[fileKey.split('.').pop()?.toLowerCase() ?? '']
  if (!contentType) return notFound()
  const isPdf = contentType === 'application/pdf'

  let presignedUrl = await getCachedFileUrl(fileKey)
  if (!presignedUrl) {
    await new Promise(r => setTimeout(r, 1500))
    presignedUrl = await getCachedFileUrl(fileKey)
  }
  if (!presignedUrl) return notFound()

  // Proxy the image content — retries handle S3 write-lag on slow/home-network backends
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise(r => setTimeout(r, 500 * attempt))
    try {
      const upstream = await fetch(presignedUrl)
      if (!upstream.ok) continue
      // Vercel caps function response bodies at 4.5 MB. Direct uploads have no size limit, so send big files
      // to storage directly. Never cache the redirect: the presigned URL expires.
      if (Number(upstream.headers.get('content-length')) > REDIRECT_OVER) {
        await upstream.body?.cancel()
        return NextResponse.redirect(presignedUrl, { status: 302, headers: NO_STORE })
      }
      const body = await upstream.arrayBuffer()
      return new NextResponse(body, {
        headers: {
          'Content-Type': contentType,
          'X-Content-Type-Options': 'nosniff',
          // Browser PDF viewers render nothing inside a CSP sandbox, so PDFs omit it (still no scripts/resources).
          'Content-Security-Policy': isPdf ? "default-src 'none'" : "default-src 'none'; sandbox",
          'Content-Disposition': `inline; filename="${isPdf ? 'receipt.pdf' : 'receipt'}"`,
          'Cache-Control': cacheControl,
        },
      })
    } catch { continue }
  }

  return NextResponse.json({ error: 'Upstream unavailable' }, { status: 502, headers: NO_STORE })
}
