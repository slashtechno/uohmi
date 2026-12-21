import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { env } from './env'

// Single admin. The session cookie holds an HMAC of SESSION_SECRET, not the secret itself;
// changing SESSION_SECRET signs every session out.
export const SESSION_COOKIE = 'uohmi_session'
const SESSION_MAX_AGE = 60 * 60 * 24 * 30

const digest = (value: string) => createHash('sha256').update(value).digest()
const safeEqual = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))

function sessionToken(): string {
  return createHmac('sha256', env().SESSION_SECRET).update('uohmi admin session v1').digest('base64url')
}

export const isValidSession = (value: string | undefined) => !!value && safeEqual(value, sessionToken())

export const checkPassword = (password: string) => safeEqual(password, env().ADMIN_PASSWORD)

export async function isAdmin(): Promise<boolean> {
  return isValidSession((await cookies()).get(SESSION_COOKIE)?.value)
}

export async function startSession() {
  (await cookies()).set(SESSION_COOKIE, sessionToken(), {
    httpOnly: true,
    secure: env().NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  })
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE)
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
