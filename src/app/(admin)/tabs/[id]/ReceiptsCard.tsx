'use client'
import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { AttachmentGallery, type GalleryFile } from '@/components/receipts/AttachmentGallery'
import { ReceiptDropzone } from '@/components/receipts/ReceiptDropzone'
import { Card, CardHeader } from '@/components/ui/Card'
import { useAction } from '@/hooks/useAction'
import { useUploads } from '@/hooks/useUploads'
import { attachFiles, removeAttachment } from '../actions'

export function ReceiptsCard({ tabId, files, canEdit }: { tabId: string; files: GalleryFile[]; canEdit: boolean }) {
  const uploads = useUploads({ parse: false })
  const [attach] = useAction(attachFiles)
  const [remove] = useAction(removeAttachment)
  const { ready, busy, reset } = uploads
  const attaching = useRef(false)

  // Attach as soon as every chosen file is in storage (once per batch: `ready` changes every render).
  useEffect(() => {
    if (busy || ready.length === 0 || attaching.current) return
    attaching.current = true
    // On failure the toast explains it; clearing avoids retrying in a loop, and the user can drop the files again.
    // Files attach right away and leave the list, so a duplicate is reported as a toast rather than on its chip.
    for (const u of uploads.uploads) {
      if (u.duplicate && u.key) toast.warning(u.duplicate, { duration: 10_000, action: { label: 'Remove', onClick: () => remove(tabId, u.key!) } })
    }
    attach(tabId, ready).then(reset).finally(() => { attaching.current = false })
  }, [busy, ready, attach, remove, tabId, reset, uploads.uploads])

  return (
    <Card>
      <CardHeader title="Receipts" count={files.length} />
      {files.length > 0 && <div className="mb-4"><AttachmentGallery files={files} onRemove={canEdit ? key => remove(tabId, key) : undefined} /></div>}
      {canEdit && <ReceiptDropzone uploads={uploads.uploads} onFiles={uploads.add} onRemove={uploads.remove} onRetry={uploads.retry} label="Attach receipts" />}
    </Card>
  )
}
