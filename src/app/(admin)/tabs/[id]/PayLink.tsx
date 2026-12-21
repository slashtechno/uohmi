'use client'
import { useState } from 'react'
import { Check, Copy, ExternalLink, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ConfirmAction } from '@/components/ui/Dialog'
import { plural } from '@/lib/format'
import { rotateLink } from '../actions'

export function PayLink({ tabId, url, canRotate, attachmentCount }: { tabId: string; url: string; canRotate: boolean; attachmentCount: number }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <div>
      <div className="flex items-center gap-1 rounded-lg bg-card-hover p-1 pl-3">
        <span className="flex-1 truncate font-mono text-xs text-ink-3">{url}</span>
        <Button variant="ghost" size="sm" onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? 'Copied' : 'Copy'}</Button>
        <Button asChild variant="ghost" size="icon" aria-label="Open pay page"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink /></a></Button>
        {canRotate && (
          <ConfirmAction
            trigger={<Button variant="ghost" size="icon" aria-label="Replace payment link" title="Replace payment link"><RotateCcw /></Button>}
            title="Replace payment link"
            description="The current link stops working, and they're emailed the new one."
            confirmLabel="Replace link"
            action={() => rotateLink(tabId)}
          />
        )}
      </div>
      {attachmentCount > 0 && <p className="mt-1.5 text-xs text-ink-3">They can see {plural(attachmentCount, 'receipt')} through this link.</p>}
    </div>
  )
}
