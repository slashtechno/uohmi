import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { env } from './env'

// Single admin. Cookies hold a value signed with SESSION_SECRET, so they're checked without a
// database read (the proxy checks every request). Changing SESSION_SECRET signs every session out.
export const SESSION_COOKIE = 'uohmi_session'
const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30

const digest = (value: string) => createHash('sha256').update(value).digest()
/** Constant-time string comparison (hashing first makes the lengths equal). */
export const safeEqual = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))

const sign = (payload: string) => createHmac('sha256', env().SESSION_SECRET).update(payload).digest('base64url')

/** `payload.signature`: tamper-evident, not secret. */
function seal(payload: string): string {
  return `${payload}.${sign(payload)}`
}

/** The payload, if `value` was sealed here with the current SESSION_SECRET. */
function unseal(value: string | undefined): string | null {
  const dot = value?.lastIndexOf('.') ?? -1
  if (!value || dot < 0) return null
  const payload = value.slice(0, dot)
  return safeEqual(value.slice(dot + 1), sign(payload)) ? payload : null
}

/** A session is `session.<issuedAt ms>`, sealed; it expires SESSION_MAX_AGE_S after sign-in. */
export function isValidSession(value: string | undefined): boolean {
  const [kind, issuedAt] = unseal(value)?.split('.') ?? []
  return kind === 'session' && Date.now() - Number(issuedAt) < SESSION_MAX_AGE_S * 1000
}

export const checkPassword = (password: string) => safeEqual(password, env().ADMIN_PASSWORD)

export async function isAdmin(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value)
}

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: env().NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge,
  path: '/',
})

export async function startSession() {
  (await cookies()).set(SESSION_COOKIE, seal(`session.${Date.now()}`), cookieOptions(SESSION_MAX_AGE_S))
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE)
}

// A passkey ceremony's challenge, kept between issuing options and verifying the response.
const CHALLENGE_COOKIE = 'uohmi_webauthn'
const CHALLENGE_MAX_AGE_S = 5 * 60

export async function rememberChallenge(challenge: string) {
  (await cookies()).set(CHALLENGE_COOKIE, seal(`${Date.now()}.${challenge}`), cookieOptions(CHALLENGE_MAX_AGE_S))
}

/** The challenge issued in the last few minutes, used once. */
export async function takeChallenge(): Promise<string | null> {
  const jar = await cookies()
  const payload = unseal(jar.get(CHALLENGE_COOKIE)?.value)
  jar.delete(CHALLENGE_COOKIE)
  const dot = payload?.indexOf('.') ?? -1
  if (!payload || dot < 0 || Date.now() - Number(payload.slice(0, dot)) > CHALLENGE_MAX_AGE_S * 1000) return null
  return payload.slice(dot + 1)
}

/** Only same-site paths, so `?next=` can't send someone off-site after login. */
export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string' || !next.startsWith('/')) return '/'
  // Parse like a browser would: it strips tabs and newlines ("/\t/evil.com") and resolves dot
  // segments ("/.//evil.com"), either of which can leave a protocol-relative "//evil.com".
  const base = 'http://same-origin.invalid'
  const url = new URL(next, base)
  const path = url.pathname + url.search + url.hash
  return url.origin === base && !/^\/[/\\]/.test(path) ? path : '/'
}
