'use client'
import { AlertDialog, Dialog as RadixDialog } from 'radix-ui'
import { X } from 'lucide-react'
import { useState } from 'react'
import type { ActionResult } from '@/lib/action'
import { useAction } from '@/hooks/useAction'
import { Button } from './Button'

const overlay = 'fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-fade-in'
const panel = 'fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 shadow-xl data-[state=open]:animate-fade-in focus:outline-none'

/**
 * A button that asks for confirmation, then runs a server action. The dialog stays open with a
 * spinner until the action finishes, so a slow action (sending an email) can't be double-submitted.
 */
export function ConfirmAction({ trigger, title, description, confirmLabel, danger, action, undo, children }: {
  trigger: React.ReactElement
  title: string
  description: React.ReactNode
  confirmLabel: string
  danger?: boolean
  action: () => Promise<ActionResult<unknown>>
  /** Offered as Undo in the success toast. */
  undo?: () => Promise<ActionResult<unknown>>
  /** Options shown under the description, e.g. a checkbox. */
  children?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [run, pending] = useAction(action, { undo })
  return (
    <AlertDialog.Root open={open} onOpenChange={o => !pending && setOpen(o)}>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlay} />
        <AlertDialog.Content className={panel}>
          <AlertDialog.Title className="mb-2 text-lg font-semibold text-ink">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mb-6 text-sm text-ink-2">{description}</AlertDialog.Description>
          {children && <div className="-mt-2 mb-6">{children}</div>}
          <div className="flex justify-end gap-3">
            <AlertDialog.Cancel asChild><Button disabled={pending}>Cancel</Button></AlertDialog.Cancel>
            <Button
              variant={danger ? 'danger' : 'primary'}
              pending={pending}
              onClick={async () => { if ((await run()).ok) setOpen(false) }}
            >
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

/** A dialog holding a form. `children` gets `close` so the form can dismiss it after success. */
export function FormDialog({ trigger, title, description, children }: {
  trigger: React.ReactElement
  title: string
  description?: React.ReactNode
  children: (close: () => void) => React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <RadixDialog.Root open={open} onOpenChange={setOpen}>
      <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={overlay} />
        <RadixDialog.Content className={panel} {...(description ? {} : { 'aria-describedby': undefined })}>
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <RadixDialog.Title className="text-lg font-semibold text-ink">{title}</RadixDialog.Title>
              {description && <RadixDialog.Description className="mt-1 text-sm text-ink-2">{description}</RadixDialog.Description>}
            </div>
            <RadixDialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X /></Button></RadixDialog.Close>
          </div>
          {children(() => setOpen(false))}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
