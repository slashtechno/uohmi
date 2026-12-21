'use server'
import type { AuthenticationResponseJSON } from '@simplewebauthn/server'
import { z } from 'zod'
import { publicAction } from '@/lib/action'
import { safeNextPath } from '@/lib/auth'
import * as signIn from '@/lib/sign-in'

// Anyone can call these (they're how you sign in); lib/sign-in.ts rate-limits failures.

const passwordInput = z.object({ password: z.string().max(500), code: z.string().max(20).optional(), next: z.string().optional() })

export const signInWithPassword = publicAction(async (input: z.input<typeof passwordInput>) => {
  const { password, code, next } = passwordInput.parse(input)
  const result = await signIn.signInWithPassword(password, code || undefined)
  return result === 'needs-code' ? { data: 'needs-code' as const } : { redirectTo: safeNextPath(next) }
})

export const passkeySignInOptions = publicAction(async () => ({ data: await signIn.passkeySignInOptions() }))

export const signInWithPasskey = publicAction(async (response: AuthenticationResponseJSON, next?: string) => {
  // The library validates the response's shape and signature.
  await signIn.signInWithPasskey(response)
  return { redirectTo: safeNextPath(next) }
})
