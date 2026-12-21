'use server'
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server'
import { z } from 'zod'
import { adminAction } from '@/lib/action'
import { endSession } from '@/lib/auth'
import * as signIn from '@/lib/sign-in'

const code = z.string().trim().min(6, 'Enter the 6-digit code.').max(10)
const name = z.string().trim().min(1, 'Give it a name.').max(60)

export const newTotpSecret = adminAction(async () => ({ data: await signIn.newTotpSecret() }))

export const enableTotp = adminAction(async (secret: string, input: string) => {
  await signIn.enableTotp(z.string().regex(/^[A-Z2-7]+=*$/).parse(secret), code.parse(input))
  return { message: 'Authenticator app on. Sign-in now asks for a code.' }
})

export const disableTotp = adminAction(async (input: string) => {
  await signIn.disableTotp({ code: code.parse(input) })
  return { message: 'Authenticator app removed' }
})

/** For when the authenticator app is lost: a passkey proves it's you instead. */
export const disableTotpWithPasskey = adminAction(async (response: AuthenticationResponseJSON) => {
  await signIn.disableTotp({ passkey: response })
  return { message: 'Authenticator app removed' }
})

/** Changing sign-in methods needs a recent sign-in: this starts one and comes back here. */
export const signInAgain = adminAction(async () => {
  await endSession()
  return { redirectTo: '/login?next=/security' }
})

export const passkeyOptions = adminAction(async () => ({ data: await signIn.passkeyOptions() }))

export const passkeyRegistrationOptions = adminAction(async () => ({ data: await signIn.passkeyRegistrationOptions() }))

export const registerPasskey = adminAction(async (response: RegistrationResponseJSON, label: string) => {
  await signIn.registerPasskey(response, name.parse(label))
  return { message: 'Passkey added' }
})

export const removePasskey = adminAction(async (id: string) => {
  await signIn.removePasskey(z.string().min(1).parse(id))
  return { message: 'Passkey removed' }
})
