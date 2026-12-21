import { getTabByToken, listAttachments } from '@/lib/db'
import { notFound, serveFile } from '@/lib/serve-file'

// Payer access to a tab's attachments. The pay token authorizes it, so rotating the link revokes access.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; key: string[] }> }) {
  const { token, key } = await params
  const fileKey = key.join('/')
  const tab = await getTabByToken(token)  // uncached on purpose: rotation must take effect at once
  if (!tab || !(await listAttachments(tab.id)).some(a => a.key === fileKey)) return notFound()
  // `private`: a shared cache must not keep serving the file after the token is rotated.
  return serveFile(fileKey, 'private, max-age=3600')
}
