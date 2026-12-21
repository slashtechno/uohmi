import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { env } from './env'

// Single admin. Cookies hold a value signed with SESSION_SECRET, so they're checked without a
// database read (the proxy checks every request). Changing SESSION_SECRET signs every session out.
export const SESSION_COOKIE = 'uohmi_session'
const SESSION_MAX_AGE_S = 60 * 60 * 24 * 30

const digest = (value: string) => createHash('sha256').update(value).digest()
/** Constant-time string comparison (hashing first makes the lengths equal). */
const safeEqual = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))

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

/** When a session cookie signed in (ms), if it's ours and unexpired. A session is `session.<issuedAt ms>`, sealed. */
function sessionStart(value: string | undefined): number | null {
  const [kind, issuedAt] = unseal(value)?.split('.') ?? []
  const at = Number(issuedAt)
  return kind === 'session' && Date.now() - at < SESSION_MAX_AGE_S * 1000 ? at : null
}

export const isValidSession = (value: string | undefined) => sessionStart(value) !== null

/** When this request's session signed in, or null when signed out. */
export async function signedInAt(): Promise<number | null> {
  return sessionStart((await cookies()).get(SESSION_COOKIE)?.value)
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

// Passkey challenges are stateless: a sealed purpose, time and nonce. The server recognizes its own
// without storing them, so the browser can fetch one before the click (a prompt must start right
// on the click) and several can be outstanding at once.
const CHALLENGE_MAX_AGE_MS = 5 * 60 * 1000

export type ChallengePurpose = 'sign-in' | 'register'

export const newChallenge = (purpose: ChallengePurpose) => seal(`${purpose}.${Date.now()}.${randomBytes(16).toString('base64url')}`)

/** Whether `challenge` (base64url, as the browser returns it) is one of ours, for this purpose, and recent. */
export function isOwnChallenge(purpose: ChallengePurpose, challenge: string): boolean {
  const [kind, issuedAt] = unseal(Buffer.from(challenge, 'base64url').toString('utf8'))?.split('.') ?? []
  return kind === purpose && Date.now() - Number(issuedAt) < CHALLENGE_MAX_AGE_MS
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
