import { NextResponse } from 'next/server'
import { z } from 'zod'
import { adminRoute } from '@/lib/action'
import { findDuplicateReceipt } from '@/lib/db'
import { getDriver } from '@/lib/db/driver'
import { mediaTypeOf, UPLOAD_KEY } from '@/lib/files'
import { parseReceipt, UnsupportedReceiptError } from '@/lib/receipt-parser'

// Reads an uploaded receipt (see /api/uploads) by key and extracts its line items. A route rather than
// a server action because the browser parses several receipts at once, and actions run one at a time.
export const POST = adminRoute(async req => {
  const body = z.object({ key: z.string().regex(UPLOAD_KEY), sha256: z.hash('sha256').optional() }).safeParse(await req.json().catch(() => null))
  const mediaType = body.success ? mediaTypeOf(body.data.key) : undefined
  if (!body.success || !mediaType) return NextResponse.json({ error: 'Invalid key' }, { status: 400 })

  const bytes = await (await getDriver()).read(body.data.key)
  if (!bytes) return NextResponse.json({ error: "File storage isn't responding right now. Try again in a few minutes." }, { status: 503 })
  try {
    const parsed = await parseReceipt(bytes, mediaType)
    // The same file, or another of the same purchase (say, a second photo of one receipt).
    const duplicate = await findDuplicateReceipt({ sha256: body.data.sha256, purchasedOn: parsed.date, totalCents: parsed.totalCents })
    if (duplicate) parsed.warnings.unshift(duplicate)
    return NextResponse.json(parsed)
  } catch (e) {
    if (e instanceof UnsupportedReceiptError) return NextResponse.json({ error: e.message }, { status: 422 })
    console.error('Receipt parse failed:', e)
    return NextResponse.json({ error: 'Could not read this receipt.' }, { status: 502 })
  }
})
