import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import { Secret, TOTP } from 'otpauth'
import QRCode from 'qrcode'
import { ActionError } from './action'
import { checkPassword, rememberChallenge, startSession, takeChallenge } from './auth'
import { APP } from './branding'
import * as db from './db'
import { appUrl } from './env'

// Sign-in rules. The password, plus a code from an authenticator app once one is set up; or a passkey
// alone, which already proves possession and presence. Failures of either count toward one limit.

const MAX_FAILURES = 10
const FAILURE_WINDOW_MS = 15 * 60 * 1000

/** Passkeys are bound to this host: they work on the production domain (or localhost), not on previews. */
function relyingParty() {
  const url = new URL(appUrl())
  return { rpID: url.hostname, origin: url.origin }
}

async function signInState() {
  const state = await db.getSignInState()
  const throttle = state.loginThrottle
  const windowOpen = throttle && Date.now() - Date.parse(throttle.since) < FAILURE_WINDOW_MS
  if (windowOpen && throttle.count >= MAX_FAILURES) {
    const minutes = Math.ceil((Date.parse(throttle.since) + FAILURE_WINDOW_MS - Date.now()) / 60_000)
    throw new ActionError(`Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`)
  }
  const recordFailure = () => db.setLoginThrottle(
    windowOpen ? { count: throttle.count + 1, since: throttle.since } : { count: 1, since: new Date().toISOString() },
    !!throttle,
  )
  return { ...state, recordFailure }
}

function totpFor(secret: string) {
  return new TOTP({ issuer: APP.name, label: 'admin', secret: Secret.fromBase32(secret) })
}

/** One step either side of now, for clock drift. */
const validCode = (secret: string, code: string) => totpFor(secret).validate({ token: code.replace(/\s/g, ''), window: 1 }) !== null

const totpSecret = (credentials: db.Credential[]) => credentials.find(c => c.kind === 'totp')?.secret

/** Signs in with the password, and the code when an authenticator app is set up. */
export async function signInWithPassword(password: string, code: string | undefined): Promise<'signed-in' | 'needs-code'> {
  const { credentials, recordFailure } = await signInState()
  if (!checkPassword(password)) {
    await recordFailure()
    throw new ActionError('Wrong password. Try again.')
  }
  const secret = totpSecret(credentials)
  if (secret) {
    if (!code) return 'needs-code'
    if (!validCode(secret, code)) {
      await recordFailure()
      throw new ActionError("That code didn't work. Use the newest one from your authenticator app.")
    }
  }
  await startSession()
  return 'signed-in'
}

export async function passkeySignInOptions() {
  await signInState()
  const options = await generateAuthenticationOptions({ rpID: relyingParty().rpID, userVerification: 'preferred' })
  await rememberChallenge(options.challenge)
  return options
}

export async function signInWithPasskey(response: AuthenticationResponseJSON) {
  const { credentials, recordFailure } = await signInState()
  const passkey = credentials.find(c => c.kind === 'passkey' && c.id === response.id)
  const challenge = await takeChallenge()
  if (!passkey?.publicKey || !challenge) {
    await recordFailure()
    throw new ActionError(passkey ? 'That took too long. Try again.' : "That passkey isn't registered here.")
  }
  const { rpID, origin } = relyingParty()
  const result = await verifyAuthenticationResponse({
    response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID,
    credential: { id: passkey.id, publicKey: isoBase64URL.toBuffer(passkey.publicKey), counter: passkey.counter, transports: transportsOf(passkey) },
  }).catch(() => null)
  if (!result?.verified) {
    await recordFailure()
    throw new ActionError("That passkey couldn't be verified. Try again.")
  }
  await db.updateCredential(passkey.id, { counter: result.authenticationInfo.newCounter, lastUsedAt: new Date().toISOString() })
  await startSession()
}

const transportsOf = (c: db.Credential) => (c.transports ? c.transports.split(',') : undefined) as AuthenticatorTransport[] | undefined

// ── Managing factors (admin only; callers check the session) ───────────────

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
  const { credentials } = await db.getSignInState()
  if (totpSecret(credentials)) throw new ActionError('An authenticator app is already set up.')
  if (!validCode(secret, code)) throw new ActionError("That code didn't match. Check the app shows uohmi and try the newest code.")
  await db.addCredential({ id: 'totp', kind: 'totp', name: 'Authenticator app', secret, counter: 0 })
}

/** Needs a current code, so a stolen session alone can't turn the second factor off. */
export async function disableTotp(code: string) {
  const secret = totpSecret((await db.getSignInState()).credentials)
  if (!secret) return
  if (!validCode(secret, code)) throw new ActionError("That code didn't work. Use the newest one from your authenticator app.")
  await db.removeCredential('totp')
}

export async function passkeyRegistrationOptions() {
  const { credentials } = await db.getSignInState()
  const options = await generateRegistrationOptions({
    rpName: APP.name,
    rpID: relyingParty().rpID,
    userName: 'admin',
    attestationType: 'none',
    // Discoverable, so signing in needs no username first.
    authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    excludeCredentials: credentials.filter(c => c.kind === 'passkey').map(c => ({ id: c.id, transports: transportsOf(c) })),
  })
  await rememberChallenge(options.challenge)
  return options
}

export async function registerPasskey(response: RegistrationResponseJSON, name: string) {
  const challenge = await takeChallenge()
  if (!challenge) throw new ActionError('That took too long. Try again.')
  const { rpID, origin } = relyingParty()
  const result = await verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID }).catch(() => null)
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

export async function removePasskey(id: string) {
  await db.removeCredential(id)
}
