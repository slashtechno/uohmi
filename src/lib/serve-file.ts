import { NextResponse } from 'next/server'
import { getDriver } from './db/driver'
import { mediaTypeOf } from './files'

const NO_STORE = { 'Cache-Control': 'no-store' }
export const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE })

// Presigned GET URLs last an hour; reuse them for 45 minutes to avoid a presign call per view.
const urlCache = new Map<string, { url: string; at: number }>()
const URL_TTL = 45 * 60 * 1000

async function cachedDownloadUrl(key: string): Promise<string | null> {
  const hit = urlCache.get(key)
  if (hit && Date.now() - hit.at < URL_TTL) return hit.url
  const url = await (await getDriver()).downloadUrl(key)
  if (url) urlCache.set(key, { url, at: Date.now() })
  return url
}

// Vercel caps function responses at 4.5 MB; larger files are sent to storage directly.
const REDIRECT_OVER = 4_000_000

/**
 * Streams a stored file. Callers must already have authorized access to `key`. `cacheControl` differs
 * by caller: admin URLs are immutable, payer URLs are scoped to a token that can be rotated.
 */
export async function serveFile(key: string, cacheControl: string): Promise<Response> {
  const contentType = mediaTypeOf(key)
  if (!contentType) return notFound()
  const pdf = contentType === 'application/pdf'
  const headers = {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    // Browser PDF viewers render nothing inside a CSP sandbox, so PDFs omit it (still no scripts or resources).
    'Content-Security-Policy': pdf ? "default-src 'none'" : "default-src 'none'; sandbox",
    'Content-Disposition': `inline; filename="${pdf ? 'receipt.pdf' : 'receipt'}"`,
    'Cache-Control': cacheControl,
  }

  const url = await cachedDownloadUrl(key)
  if (url?.startsWith('http')) {
    // Retries cover storage write-lag right after an upload.
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0) await new Promise(r => setTimeout(r, 500 * attempt))
      const upstream = await fetch(url).catch(() => null)
      if (!upstream?.ok) continue
      if (Number(upstream.headers.get('content-length')) > REDIRECT_OVER) {
        await upstream.body?.cancel()
        // Never cache the redirect: the presigned URL expires.
        return NextResponse.redirect(url, { status: 302, headers: NO_STORE })
      }
      return new NextResponse(upstream.body, { headers })
    }
    return NextResponse.json({ error: 'Storage unavailable' }, { status: 502, headers: NO_STORE })
  }

  // Local driver: no presigned URLs, read the bytes directly.
  const bytes = await (await getDriver()).read(key)
  return bytes ? new NextResponse(bytes, { headers }) : notFound()
}
