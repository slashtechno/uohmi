'use client'
import { useRouter } from 'next/navigation'
import { useCallback, useTransition } from 'react'
import { toast } from 'sonner'
import type { ActionResult } from '@/lib/action'

/**
 * Runs a server action in a transition and reports its result as a toast. Resolves to the result
 * so callers can react (reset a form, close a dialog); navigates when the action returns redirectTo.
 */
export function useAction<A extends unknown[], T>(action: (...args: A) => Promise<ActionResult<T>>) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  const run = useCallback((...args: A) => new Promise<ActionResult<T>>(resolve => {
    startTransition(async () => {
      let result: ActionResult<T>
      try {
        result = await action(...args)
      } catch {
        result = { ok: false, error: 'Something went wrong. Check your connection and try again.' }
      }
      if (result.ok) {
        if (result.message) toast.success(result.message)
        if (result.redirectTo) router.push(result.redirectTo)
      } else {
        toast.error(result.error)
      }
      resolve(result)
    })
  }), [action, router])

  return [run, pending] as const
}
