'use client'
import { useState } from 'react'
import Lightbox from 'yet-another-react-lightbox'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import 'yet-another-react-lightbox/styles.css'
import { FileText, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { isPdf } from '@/lib/files'

export type GalleryFile = { key: string; url: string; name?: string }

/** Receipt thumbnails. Images open in a zoomable lightbox (receipts are small print); PDFs in a new tab. */
export function AttachmentGallery({ files, onRemove, size = 'md' }: {
  files: GalleryFile[]
  onRemove?: (key: string) => void
  size?: 'sm' | 'md'
}) {
  const images = files.filter(f => !isPdf(f.key))
  const [index, setIndex] = useState(-1)
  const box = cn('relative overflow-hidden rounded-lg border border-border transition-opacity hover:opacity-90', size === 'sm' ? 'size-16' : 'size-20')

  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {files.map(f => (
          <li key={f.key} className="group relative">
            {isPdf(f.key) ? (
              <a href={f.url} target="_blank" rel="noopener noreferrer" className={cn(box, 'flex flex-col items-center justify-center gap-1 bg-card-hover px-1 text-xs text-ink-2')} aria-label={`Open ${f.name ?? 'PDF receipt'}`}>
                <FileText className="size-5" />
                <span className="w-full truncate text-center">{f.name ?? 'PDF'}</span>
              </a>
            ) : (
              <button type="button" onClick={() => setIndex(images.indexOf(f))} className={cn(box, 'cursor-zoom-in')} aria-label={`View ${f.name ?? 'receipt'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt="" loading="lazy" className="size-full object-cover" />
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={() => onRemove(f.key)}
                aria-label={`Remove ${f.name ?? 'receipt'}`}
                className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-card text-ink-3 shadow-sm hover:text-s-confirm-text"
              >
                <X className="size-3" />
              </button>
            )}
          </li>
        ))}
      </ul>
      <Lightbox
        open={index >= 0}
        index={index}
        close={() => setIndex(-1)}
        slides={images.map(f => ({ src: f.url, alt: f.name ?? 'Receipt' }))}
        plugins={[Zoom]}
        zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }}
        carousel={{ finite: true }}
        render={images.length <= 1 ? { buttonPrev: () => null, buttonNext: () => null } : undefined}
      />
    </>
  )
}
