import { NextRequest } from 'next/server'
import { getTab } from '@/lib/db'
import { serveReceipt, notFound } from '@/lib/serve-receipt'

// Cache tab receipt key verification to avoid repeated GSDB lookups.
// The list grows on every upload, so a miss must refetch (see GET) rather than 404.
const tabCache = new Map<string, { keys: string[]; at: number }>()
const TAB_TTL = 5 * 60 * 1000

// Returns null when the tab doesn't exist (e.g. deleted by a merge), so callers can skip retries.
async function getTabReceiptKeys(tabId: string, fresh = false): Promise<string[] | null> {
  const cached = tabCache.get(tabId)
  if (!fresh && cached && Date.now() - cached.at < TAB_TTL) return cached.keys
  const tab = await getTab(tabId)
  if (!tab) return null
  const keys = tab.receiptFileKeys ?? []
  tabCache.set(tabId, { keys, at: Date.now() })
  return keys
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params
  const fileKey = key.join('/')

  // Only serve keys in the receipts namespace
  if (!fileKey.startsWith('receipts/')) {
    return notFound()
  }

  // Verify the key actually belongs to a tab (prevents fishing for arbitrary S3 objects)
  // Tab ids are fixed-length nanoid(10) and may themselves contain '-', so slice rather than split.
  const tabId = fileKey.split('/')[1]?.slice(0, 10)
  if (!tabId || tabId.length < 10) return notFound()
  // A miss may just be a stale cache entry (file uploaded after it was cached), so refetch once.
  let receiptKeys = await getTabReceiptKeys(tabId)
  if (!receiptKeys?.includes(fileKey)) receiptKeys = await getTabReceiptKeys(tabId, true)
  // The sheet can lag a second or two behind a fresh upload, so give an existing tab one more chance before 404ing.
  if (receiptKeys && !receiptKeys.includes(fileKey)) {
    await new Promise(r => setTimeout(r, 1500))
    receiptKeys = await getTabReceiptKeys(tabId, true)
  }
  if (!receiptKeys?.includes(fileKey)) return notFound()

  // Admin-only (proxy enforces the session). Keys carry a nanoid, so the same key is always the same content.
  return serveReceipt(fileKey, 'private, max-age=31536000, immutable')
}
