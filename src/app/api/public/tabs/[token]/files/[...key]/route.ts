import { NextRequest } from 'next/server'
import { getTabByToken } from '@/lib/db'
import { serveReceipt, notFound } from '@/lib/serve-receipt'

// Payer-facing receipt access. Authorization is the tab's pay token: the key must be listed on the
// tab that token resolves to, so rotating the link immediately revokes access to its receipts.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string; key: string[] }> }) {
  const { token, key } = await params
  const fileKey = key.join('/')
  const tab = await getTabByToken(token)  // uncached on purpose: rotation must take effect at once
  if (!tab || !(tab.receiptFileKeys ?? []).includes(fileKey)) return notFound()
  // `private`: never let a shared CDN keep serving the file after the token is rotated.
  return serveReceipt(fileKey, 'private, max-age=3600')
}
