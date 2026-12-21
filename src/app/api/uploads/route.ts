import { NextResponse } from 'next/server'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { adminRoute } from '@/lib/action'
import { findDuplicateReceipt } from '@/lib/db'
import { getDriver } from '@/lib/db/driver'
import { isMediaType, MEDIA_TYPES } from '@/lib/files'

// Presigns a direct browser-to-storage upload, so file bytes never pass through a function body
// (Vercel caps those at 4.5 MB). The file is kept only once a Files row points at it (lib/housekeeping.ts sweeps the rest).
export const POST = adminRoute(async req => {
  const body = z.object({ mediaType: z.string(), sha256: z.hash('sha256').optional() }).safeParse(await req.json().catch(() => null))
  if (!body.success || !isMediaType(body.data.mediaType)) {
    return NextResponse.json({ error: 'Use an image (PNG, JPEG, WebP, GIF) or a PDF.' }, { status: 415 })
  }
  const key = `uploads/${nanoid(16)}.${MEDIA_TYPES[body.data.mediaType]}`
  const [uploadUrl, duplicate] = await Promise.all([
    (await getDriver()).presignUpload(key).catch((e: unknown) => {
      console.error(e)
      return null
    }),
    // Sent only for files that won't be read (reading checks for duplicates itself). A warning, never a refusal.
    body.data.sha256 ? findDuplicateReceipt({ sha256: body.data.sha256 }) : null,
  ])
  // gsdb presigns against its S3 storage, which can be down on its own (e.g. the NAS updating).
  if (!uploadUrl) return NextResponse.json({ error: "File storage isn't responding right now. Try again in a few minutes." }, { status: 503 })
  return NextResponse.json({ key, uploadUrl, duplicate: duplicate ?? undefined })
})
