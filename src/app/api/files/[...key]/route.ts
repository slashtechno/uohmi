import { adminRoute } from '@/lib/action'
import { mediaTypeOf } from '@/lib/files'
import { notFound, serveFile } from '@/lib/serve-file'

// Admin view of any stored upload or receipt. Keys carry a nanoid, so a key's content never changes.
export const GET = adminRoute<{ params: Promise<{ key: string[] }> }>(async (_req, { params }) => {
  const key = (await params).key.join('/')
  if (!/^(uploads|receipts)\//.test(key) || !mediaTypeOf(key)) return notFound()
  return serveFile(key, 'private, max-age=31536000, immutable')
})
