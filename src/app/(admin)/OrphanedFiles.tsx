'use client'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { ConfirmAction } from '@/components/ui/Dialog'
import { useAction } from '@/hooks/useAction'
import { plural } from '@/lib/format'
import { deleteOrphanedFiles } from './actions'

/** Stored receipts no tab points at (e.g. left by an interrupted upload or an old bug). */
export function OrphanedFiles({ keys }: { keys: string[] }) {
  const [remove, pending] = useAction(deleteOrphanedFiles)
  return (
    <Card className="mt-8">
      <CardHeader
        title="Unattached files"
        count={keys.length}
        action={keys.length > 1 && (
          <ConfirmAction
            trigger={<Button variant="danger" size="sm"><Trash2 />Delete all</Button>}
            title="Delete unattached files"
            description={`Permanently delete ${plural(keys.length, 'file')} from storage? No tab uses them.`}
            confirmLabel="Delete all"
            danger
            action={() => deleteOrphanedFiles(keys)}
          />
        )}
      />
      <p className="mb-3 text-sm text-ink-3">These receipts are in storage but no tab points at them.</p>
      <ul className="space-y-2">
        {keys.map(key => (
          <li key={key} className="flex items-center justify-between gap-2">
            <a href={`/api/files/${key}`} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-xs text-ink-2 hover:text-accent">
              {key.replace(/^receipts\//, '')}
            </a>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => remove([key])} aria-label={`Delete ${key}`}><Trash2 /></Button>
          </li>
        ))}
      </ul>
    </Card>
  )
}
