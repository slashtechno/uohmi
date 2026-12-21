'use client'
import { useDropzone } from 'react-dropzone'
import { AlertCircle, FileText, LoaderCircle, Paperclip, RotateCw, Upload as UploadIcon, X } from 'lucide-react'
import type { Upload } from '@/hooks/useUploads'
import { cn } from '@/lib/cn'
import { ACCEPT } from '@/lib/files'

/** Receipt picker (drop or tap to choose), with a status chip per file and any errors spelled out below. */
export function ReceiptDropzone({ uploads, onFiles, onRemove, onRetry, label, hint, attach = true, disabled }: {
  uploads: Upload[]
  onFiles: (files: File[]) => void
  onRemove: (id: string) => void
  onRetry: (id: string) => void
  label: string
  /** Replaces the default line under the label. */
  hint?: string
  /** Whether the files will be kept on the tab (chips show a paperclip). */
  attach?: boolean
  disabled?: boolean
}) {
  const failed = uploads.filter(u => u.status === 'error')
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPT, onDrop: files => files.length && onFiles(files), disabled,
  })

  return (
    <div className="space-y-2">
      <div
        {...getRootProps()}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border-strong/60 bg-card-hover/60 px-4 py-5 text-center transition-colors hover:border-accent hover:bg-accent-bg/50',
          isDragActive && 'border-accent bg-accent-bg',
          disabled && 'pointer-events-none opacity-60',
        )}
      >
        <input {...getInputProps()} />
        <UploadIcon className="size-5 text-accent" />
        <p className="text-sm font-medium text-ink">{label}</p>
        <p className="text-xs text-ink-3">{hint ?? 'Drop files or tap to choose · images or PDFs'}</p>
      </div>

      {uploads.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {uploads.map(u => (
            <li key={u.id} title={u.error ?? u.duplicate ?? u.name} className={cn(
              'flex max-w-full items-center gap-2 rounded-lg border bg-card py-1 pl-1 pr-2 text-xs',
              u.status === 'error' ? 'border-s-confirm-text/40' : 'border-border',
            )}>
              {u.previewUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={u.previewUrl} alt="" className="size-8 rounded object-cover" />
                : <span className="flex size-8 items-center justify-center rounded bg-card-hover"><FileText className="size-4 text-ink-2" /></span>}
              <span className="min-w-0 max-w-40 truncate text-ink">{u.name}</span>
              <UploadStatus upload={u} />
              {attach && u.status === 'done' && <Paperclip className="size-3 text-ink-3" aria-label="Will be attached" />}
              <button type="button" onClick={() => onRemove(u.id)} aria-label={`Remove ${u.name}`} className="rounded p-0.5 text-ink-3 hover:text-s-confirm-text">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {failed.map(u => (
        <p key={u.id} className="flex items-center gap-2 text-xs text-s-confirm-text">
          <span className="min-w-0"><span className="font-medium">{u.name}:</span> {u.error}</span>
          <button type="button" onClick={() => onRetry(u.id)} className="inline-flex shrink-0 items-center gap-1 font-medium text-ink-2 hover:text-accent">
            <RotateCw className="size-3" />Retry
          </button>
        </p>
      ))}
    </div>
  )
}

function UploadStatus({ upload }: { upload: Upload }) {
  switch (upload.status) {
    case 'uploading': return <span className="flex items-center gap-1 text-ink-3"><LoaderCircle className="size-3 animate-spin" />{upload.reading ? 'Reading' : 'Uploading'}</span>
    case 'parsing': return <span className="flex items-center gap-1 text-ink-3"><LoaderCircle className="size-3 animate-spin" />Reading</span>
    case 'error': return <span className="flex items-center gap-1 text-s-confirm-text"><AlertCircle className="size-3" />{upload.key ? "Couldn't read" : 'Failed'}</span>
    case 'done':
      // Read receipts show duplicate warnings with their items; this is for files only attached.
      if (upload.duplicate) return <span className="flex items-center gap-1 text-s-confirm-text"><AlertCircle className="size-3" />Already attached</span>
      return upload.parsed ? <span className="text-s-paid-text">{upload.parsed.items.length} items</span> : null
  }
}
