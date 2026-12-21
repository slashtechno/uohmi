import { beforeEach, expect, mock, test } from 'bun:test'
import { Secret, TOTP } from 'otpauth'

// cookies() only exists inside a request; a plain map stands in for the jar.
const jar = new Map<string, string>()
mock.module('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => { jar.set(name, value) },
    delete: (name: string) => { jar.delete(name) },
  }),
}))

const { isValidSession, SESSION_COOKIE } = await import('./auth')
const db = await import('./db')
const signIn = await import('./sign-in')
const { getDriver } = await import('./db/driver')

beforeEach(async () => {
  jar.clear()
  const driver = await getDriver()
  await driver.remove('Throttles', 'key', 'login')
  await driver.remove('Credentials', 'id', 'totp')
})

test('a session cookie is valid until tampered with or 30 days old', async () => {
  expect(await signIn.signInWithPassword(process.env.ADMIN_PASSWORD!, undefined)).toBe('signed-in')
  const cookie = jar.get(SESSION_COOKIE)!
  expect(isValidSession(cookie)).toBe(true)
  // A forged sign-in time (to outlive the 30 days) with the old signature.
  expect(isValidSession(cookie.replace(/^session\.\d+/, `session.${Date.now() + 1000}`))).toBe(false)
  const thirtyOneDays = 31 * 24 * 60 * 60 * 1000
  const realNow = Date.now
  Date.now = () => realNow() + thirtyOneDays
  try { expect(isValidSession(cookie)).toBe(false) } finally { Date.now = realNow }
})

test('ten failures lock sign-in, even with the right password, and concurrent ones all count', async () => {
  const attempts = await Promise.allSettled(Array.from({ length: 10 }, () => signIn.signInWithPassword('wrong', undefined)))
  expect(attempts.every(a => a.status === 'rejected' && String(a.reason).includes('Wrong password'))).toBe(true)
  await expect(signIn.signInWithPassword(process.env.ADMIN_PASSWORD!, undefined)).rejects.toThrow('Too many failed attempts')
  expect(jar.has(SESSION_COOKIE)).toBe(false)
}, 15_000)  // guesses run one at a time, half a second apart

test('with an authenticator app on, the password alone only asks for the code', async () => {
  const secret = new Secret({ size: 20 }).base32
  await db.addCredential({ id: 'totp', kind: 'totp', secret, counter: 0 })
  const password = process.env.ADMIN_PASSWORD!

  expect(await signIn.signInWithPassword(password, undefined)).toBe('needs-code')
  expect(jar.has(SESSION_COOKIE)).toBe(false)
  await expect(signIn.signInWithPassword(password, '000000')).rejects.toThrow("code didn't work")
  const code = new TOTP({ secret: Secret.fromBase32(secret) }).generate()
  expect(await signIn.signInWithPassword(password, code)).toBe('signed-in')
  expect(isValidSession(jar.get(SESSION_COOKIE))).toBe(true)
  await expect(signIn.signInWithPassword(password, code)).rejects.toThrow("code didn't work")  // a code works once
})

test('changing sign-in methods needs a sign-in from the last 15 minutes', async () => {
  await signIn.signInWithPassword(process.env.ADMIN_PASSWORD!, undefined)
  await expect(signIn.removePasskey('none')).rejects.toThrow('already gone')  // recent: allowed through
  const realNow = Date.now
  Date.now = () => realNow() + 16 * 60 * 1000
  try {
    await expect(signIn.removePasskey('none')).rejects.toThrow('Sign in again')
  } finally { Date.now = realNow }
})
