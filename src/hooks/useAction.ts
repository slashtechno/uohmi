'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useTransition } from 'react'
import { toast } from 'sonner'
import type { ActionResult } from '@/lib/action'

type Undo = () => Promise<ActionResult<unknown>>

async function settle<T>(action: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await action()
  } catch {
    return { ok: false, error: 'Something went wrong. Check your connection and try again.' }
  }
}

/**
 * Runs a server action in a transition and reports its result as a toast. Resolves to the result
 * so callers can react (reset a form, close a dialog); navigates when the action returns redirectTo.
 * With `undo`, the success toast offers an Undo button that runs it.
 */
export function useAction<A extends unknown[], T>(action: (...args: A) => Promise<ActionResult<T>>, options: { undo?: Undo } = {}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const { undo } = options

  const report = useCallback(function report(result: ActionResult<unknown>, undoable?: Undo) {
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    if (result.message) {
      toast.success(result.message, undoable && {
        duration: 10_000,
        action: { label: 'Undo', onClick: () => startTransition(async () => report(await settle(undoable))) },
      })
    }
    if (result.redirectTo) router.push(result.redirectTo)
  }, [router])

  const run = useCallback((...args: A) => new Promise<ActionResult<T>>(resolve => {
    startTransition(async () => {
      const result = await settle(() => action(...args))
      report(result, undo)
      resolve(result)
    })
  }), [action, report, undo])

  return [run, pending] as const
}
