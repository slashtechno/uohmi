import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import { Secret, TOTP } from 'otpauth'
import pLimit from 'p-limit'
import QRCode from 'qrcode'
import { ActionError } from './action'
import { checkPassword, isOwnChallenge, newChallenge, signedInAt, startSession } from './auth'
import { APP } from './branding'
import * as db from './db'
import { appUrl } from './env'

// Sign-in rules. The password, plus a code from an authenticator app once one is set up; or a passkey
// alone, which already proves possession and presence. Wrong passwords and codes count toward a lockout.
// Passkeys skip it: they can't be guessed, and a lockout anyone can trigger mustn't keep the owner out.

const MAX_FAILURES = 10
const FAILURE_WINDOW_MS = 15 * 60 * 1000
const FAILURE_DELAY_MS = 500

/** Passkeys are bound to this host: they work on the production domain (or localhost), not on previews. */
export function relyingParty() {
  const url = new URL(appUrl())
  return { rpID: url.hostname, origin: url.origin }
}

/**
 * Guessable checks (password, TOTP code) run one at a time per server instance, so a burst of
 * concurrent guesses can't all read the count before any of them records a failure. Across
 * instances a burst can still overshoot by a few; gsdb has no atomic increment.
 */
const oneAtATime = pLimit(1)

/** The sign-in state, unless too many recent failures lock sign-in (a sliding 15-minute window). */
async function throttledState() {
  const { credentials, failures } = await db.getSignInState()
  const recent = failures.map(f => Date.parse(f.at)).filter(at => Date.now() - at < FAILURE_WINDOW_MS).sort((a, b) => a - b)
  if (recent.length >= MAX_FAILURES) {
    // Unlocks when enough of the recent failures have aged out of the window.
    const minutes = Math.ceil((recent[recent.length - MAX_FAILURES] + FAILURE_WINDOW_MS - Date.now()) / 60_000)
    throw new ActionError(`Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`)
  }
  const recordFailure = async () => {
    await db.recordThrottled('login')
    // Also slows a single client guessing one attempt at a time.
    await new Promise(r => setTimeout(r, FAILURE_DELAY_MS))
  }
  return { credentials, recordFailure }
}

function totpFor(secret: string) {
  return new TOTP({ issuer: APP.name, label: 'admin', secret: Secret.fromBase32(secret) })
}

const TOTP_PERIOD_S = 30

/** The code's time step, if it's valid now (one step either side, for clock drift). */
function codeStep(secret: string, code: string): number | null {
  const delta = totpFor(secret).validate({ token: code.replace(/\s/g, ''), window: 1 })
  return delta === null ? null : Math.floor(Date.now() / 1000 / TOTP_PERIOD_S) + delta
}

const totpOf = (credentials: db.Credential[]) => credentials.find(c => c.kind === 'totp' && c.secret) as (db.Credential & { secret: string }) | undefined

/**
 * Checks a code against the authenticator app and marks its time step used. The credential's
 * `counter` holds the last accepted step, so a code that was seen once (or an older one) is refused.
 */
async function acceptCode(totp: db.Credential & { secret: string }, code: string): Promise<boolean> {
  const step = codeStep(totp.secret, code)
  if (step === null || step <= totp.counter) return false
  await db.updateCredential(totp.id, { counter: step, lastUsedAt: new Date().toISOString() })
  return true
}

/** Signs in with the password, and the code when an authenticator app is set up. */
export const signInWithPassword = (password: string, code: string | undefined) => oneAtATime(async (): Promise<'signed-in' | 'needs-code'> => {
  const { credentials, recordFailure } = await throttledState()
  if (!checkPassword(password)) {
    await recordFailure()
    throw new ActionError('Wrong password. Try again.')
  }
  const totp = totpOf(credentials)
  if (totp) {
    if (!code) return 'needs-code'
    if (!(await acceptCode(totp, code))) {
      await recordFailure()
      throw new ActionError("That code didn't work. Use the newest one from your authenticator app.")
    }
  }
  await startSession()
  return 'signed-in'
})

/** For signing in, and for confirming a sensitive change while signed in. Needs no database read. */
export function passkeyOptions() {
  // A passkey alone signs in, so the device must check it's you (Face ID, PIN), not just that it's present.
  return generateAuthenticationOptions({ rpID: relyingParty().rpID, userVerification: 'required', challenge: newChallenge('sign-in') })
}

/** Throws unless `response` is a registered passkey answering one of our recent challenges. */
async function verifyPasskey(response: AuthenticationResponseJSON) {
  const { credentials } = await db.getSignInState()
  const passkey = credentials.find(c => c.kind === 'passkey' && c.id === response.id)
  if (!passkey?.publicKey) throw new ActionError("That passkey isn't registered here. Remove it from your password manager.")
  const { rpID, origin } = relyingParty()
  const result = await verifyAuthenticationResponse({
    response, expectedChallenge: c => isOwnChallenge('sign-in', c), expectedOrigin: origin, expectedRPID: rpID,
    credential: { id: passkey.id, publicKey: isoBase64URL.toBuffer(passkey.publicKey), counter: passkey.counter, transports: transportsOf(passkey) },
  }).catch((error: Error) => {
    console.warn('Passkey not verified:', error.message)
    return null
  })
  if (!result?.verified) throw new ActionError("That passkey couldn't be verified. Try again.")
  await db.updateCredential(passkey.id, { counter: result.authenticationInfo.newCounter, lastUsedAt: new Date().toISOString() })
}

export async function signInWithPasskey(response: AuthenticationResponseJSON) {
  await verifyPasskey(response)
  await startSession()
}

const transportsOf = (c: db.Credential) => (c.transports ? c.transports.split(',') : undefined) as AuthenticatorTransport[] | undefined

// ── Managing factors (admin only; callers check the session) ───────────────

// Adding or removing a factor needs a recent sign-in (like GitHub's sudo mode), so a stolen session
// cookie can't plant its own passkey and outlive the session. Turning TOTP off asks for proof instead.
const RECENT_SIGN_IN_MS = 15 * 60 * 1000

export async function hasRecentSignIn() {
  const at = await signedInAt()
  return at !== null && Date.now() - at < RECENT_SIGN_IN_MS
}

async function requireRecentSignIn() {
  if (!(await hasRecentSignIn())) throw new ActionError('Sign in again to change sign-in methods. It’s been more than 15 minutes.')
}

/** Factors as shown on the security page. Secrets and keys stay on the server. */
export async function listFactors() {
  const { credentials } = await db.getSignInState()
  return {
    totp: credentials.some(c => c.kind === 'totp'),
    passkeys: credentials.filter(c => c.kind === 'passkey').map(c => ({ id: c.id, name: c.name ?? 'Passkey', createdAt: c.createdAt, lastUsedAt: c.lastUsedAt })),
  }
}

/** A new secret to show as a QR code. Nothing is saved until a code from it is confirmed. */
export async function newTotpSecret() {
  const secret = new Secret({ size: 20 }).base32
  const uri = totpFor(secret).toString()
  return { secret, uri, qrSvg: await QRCode.toString(uri, { type: 'svg', margin: 1 }) }
}

export async function enableTotp(secret: string, code: string) {
  await requireRecentSignIn()
  const { credentials } = await db.getSignInState()
  if (totpOf(credentials)) throw new ActionError('An authenticator app is already set up.')
  const step = codeStep(secret, code)
  if (step === null) throw new ActionError("That code didn't match. Check the app shows uohmi and try the newest code.")
  await db.addCredential({ id: 'totp', kind: 'totp', name: 'Authenticator app', secret, counter: step })
}

/**
 * Needs a current code or a passkey, so a stolen session alone can't turn the second factor off
 * (nor guess a code: it's throttled). The passkey is the way out when the authenticator app is lost.
 */
export const disableTotp = (proof: { code: string } | { passkey: AuthenticationResponseJSON }) => oneAtATime(async () => {
  const { credentials, recordFailure } = await throttledState()
  const totp = totpOf(credentials)
  if (!totp) return
  if ('passkey' in proof) await verifyPasskey(proof.passkey)
  else if (!(await acceptCode(totp, proof.code))) {
    await recordFailure()
    throw new ActionError("That code didn't work. Use the newest one from your authenticator app.")
  }
  await db.removeCredential(totp.id)
})

export async function passkeyRegistrationOptions() {
  const { credentials } = await db.getSignInState()
  return generateRegistrationOptions({
    rpName: APP.name,
    rpID: relyingParty().rpID,
    userName: 'admin',
    attestationType: 'none',
    // Discoverable, so signing in needs no username first.
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    excludeCredentials: credentials.filter(c => c.kind === 'passkey').map(c => ({ id: c.id, transports: transportsOf(c) })),
    challenge: newChallenge('register'),
  })
}

export async function registerPasskey(response: RegistrationResponseJSON, name: string) {
  await requireRecentSignIn()
  const { rpID, origin } = relyingParty()
  const result = await verifyRegistrationResponse({
    response, expectedChallenge: c => isOwnChallenge('register', c), expectedOrigin: origin, expectedRPID: rpID,
  }).catch((error: Error) => {
    console.warn('Passkey not registered:', error.message)
    return null
  })
  if (!result?.verified) throw new ActionError("That passkey couldn't be verified. Try again.")
  const { credential } = result.registrationInfo
  await db.addCredential({
    id: credential.id,
    kind: 'passkey',
    name,
    publicKey: isoBase64URL.fromBuffer(credential.publicKey),
    counter: credential.counter,
    transports: credential.transports?.join(','),
  })
}

/** Passkeys only: the authenticator app is removed through disableTotp, which needs a code. */
export async function removePasskey(id: string) {
  await requireRecentSignIn()
  const { credentials } = await db.getSignInState()
  if (!credentials.some(c => c.id === id && c.kind === 'passkey')) throw new ActionError('That passkey is already gone.')
  await db.removeCredential(id)
}
