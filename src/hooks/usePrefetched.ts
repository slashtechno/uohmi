'use client'
import { useCallback, useEffect, useRef } from 'react'
import type { ActionResult } from '@/lib/action'

// Passkey challenges expire after five minutes (lib/auth.ts); refresh a minute early.
const FRESH_MS = 4 * 60 * 1000

/**
 * Fetches an action's data before it's needed and keeps it fresh. For work that must start on the
 * click itself: browsers only open a passkey prompt in direct response to one, not after a round trip.
 */
export function usePrefetched<T>(fetch: () => Promise<ActionResult<T>>, enabled = true) {
  const cached = useRef<{ data: T; at: number } | null>(null)

  /** Fetches now and keeps the result; null if the server couldn't be reached. */
  const load = useCallback(async (): Promise<T | null> => {
    const result = await fetch().catch(() => null)
    if (!result?.ok || result.data === undefined) return null
    cached.current = { data: result.data, at: Date.now() }
    return result.data
  }, [fetch])

  useEffect(() => {
    if (!enabled) return
    void load()
    const timer = setInterval(load, FRESH_MS)
    return () => clearInterval(timer)
  }, [enabled, load])

  /** The prefetched data if it's still fresh, synchronously, so a click handler can use it at once. */
  const ready = useCallback(() => {
    const c = cached.current
    return c && Date.now() - c.at < FRESH_MS ? c.data : null
  }, [])

  return { ready, load }
}
