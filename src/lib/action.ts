import { refresh } from 'next/cache'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isAdmin } from './auth'

// Server actions and route handlers run even when called from a page the proxy treats as public,
// so admin ones are built with these wrappers instead of relying on the proxy.

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T; redirectTo?: string }
  | { ok: false; error: string }

/** A failure whose message is safe and useful to show the user. */
export class ActionError extends Error {}

type Handler<A extends unknown[], T> = (...args: A) => Promise<Omit<Extract<ActionResult<T>, { ok: true }>, 'ok'> | void>

async function run<A extends unknown[], T>(fn: Handler<A, T>, args: A): Promise<ActionResult<T>> {
  try {
    const result = (await fn(...args)) ?? {}
    // Re-renders the current page so it shows what the action changed.
    if (!result.redirectTo) refresh()
    return { ok: true, ...result }
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.message }
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? 'Invalid input.' }
    console.error(e)
    return { ok: false, error: 'Something went wrong. Try again.' }
  }
}

export function adminAction<A extends unknown[], T = undefined>(fn: Handler<A, T>) {
  return async (...args: A): Promise<ActionResult<T>> => {
    if (!(await isAdmin())) return { ok: false, error: 'Your session expired. Sign in again.' }
    return run(fn, args)
  }
}

export function publicAction<A extends unknown[], T = undefined>(fn: Handler<A, T>) {
  return (...args: A) => run(fn, args)
}

type RouteHandler<C> = (req: Request, ctx: C) => Promise<Response>

export function adminRoute<C>(handler: RouteHandler<C>): RouteHandler<C> {
  return async (req, ctx) => {
    if (!(await isAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return handler(req, ctx)
  }
}
