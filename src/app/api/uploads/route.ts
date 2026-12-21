import { NextResponse } from 'next/server'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { adminRoute } from '@/lib/action'
import { getDriver } from '@/lib/db/driver'
import { isMediaType, MEDIA_TYPES } from '@/lib/files'

// Presigns a direct browser-to-storage upload, so file bytes never pass through a function body
// (Vercel caps those at 4.5 MB). The file is kept only once a Files row points at it (lib/housekeeping.ts sweeps the rest).
export const POST = adminRoute(async req => {
  const body = z.object({ mediaType: z.string() }).safeParse(await req.json().catch(() => null))
  if (!body.success || !isMediaType(body.data.mediaType)) {
    return NextResponse.json({ error: 'Use an image (PNG, JPEG, WebP, GIF) or a PDF.' }, { status: 415 })
  }
  const key = `uploads/${nanoid(16)}.${MEDIA_TYPES[body.data.mediaType]}`
  const uploadUrl = await (await getDriver()).presignUpload(key)
  return NextResponse.json({ key, uploadUrl })
})
