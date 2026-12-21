'use client'
import { startAuthentication, browserSupportsWebAuthn } from '@simplewebauthn/browser'
import { KeyRound } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { Suspense, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { Wordmark } from '@/components/Wordmark'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { useAction } from '@/hooks/useAction'
import { usePrefetched } from '@/hooks/usePrefetched'
import { APP } from '@/lib/branding'
import { passkeyError } from '@/lib/passkey-errors'
import { passkeySignInOptions, signInWithPasskey, signInWithPassword } from './actions'

// Passkey support is only known in the browser; the server render assumes none.
const usePasskeySupport = () => useSyncExternalStore(() => () => {}, browserSupportsWebAuthn, () => false)

function LoginForm() {
  const next = useSearchParams().get('next') ?? '/'
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [needsCode, setNeedsCode] = useState(false)
  const [submit, pending] = useAction(signInWithPassword)
  const [verifyPasskey, verifying] = useAction(signInWithPasskey)
  const passkeys = usePasskeySupport()
  const passkeyOptions = usePrefetched(passkeySignInOptions, passkeys)

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault()
    const result = await submit({ password, code: needsCode ? code : undefined, next })
    if (result.ok && result.data === 'needs-code') setNeedsCode(true)
    if (!result.ok && needsCode) setCode('')
  }

  const signInWithPasskeyFlow = async () => {
    // Normally ready, so the prompt opens on the click itself (no await before it).
    const optionsJSON = passkeyOptions.ready() ?? await passkeyOptions.load()
    if (!optionsJSON) {
      toast.error("Couldn't reach the server. Check your connection and try again.")
      return
    }
    let response
    try {
      response = await startAuthentication({ optionsJSON })
    } catch (error) {
      toast.error(passkeyError(error, 'Passkey sign-in'))
      return
    }
    await verifyPasskey(response, next)
  }

  return (
    <div className="space-y-4">
      <form onSubmit={signIn} className="space-y-4">
        {needsCode ? (
          <Field label="Code from your authenticator app">
            {id => <Input id={id} value={code} onChange={e => setCode(e.target.value)} required autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={8} />}
          </Field>
        ) : (
          <Field label="Password">
            {id => <Input id={id} type="password" value={password} onChange={e => setPassword(e.target.value)} required autoFocus autoComplete="current-password" />}
          </Field>
        )}
        <Button type="submit" variant="primary" size="lg" className="w-full" pending={pending}>{needsCode ? 'Verify' : 'Sign in'}</Button>
        {needsCode && <Button variant="link" size="sm" className="w-full" onClick={() => { setNeedsCode(false); setCode('') }}>Use a different password</Button>}
      </form>
      {passkeys && !needsCode && (
        <>
          <div className="flex items-center gap-3 text-xs text-ink-3"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
          <Button size="lg" className="w-full" pending={verifying} onClick={signInWithPasskeyFlow}><KeyRound />Sign in with a passkey</Button>
        </>
      )}
    </div>
  )
}

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 md:py-24">
      <Card className="animate-fade-in p-6 md:p-8">
        <Wordmark className="mb-2 text-3xl" />
        <p className="mb-8 text-ink-2">Sign in to your dashboard.</p>
        <Suspense><LoginForm /></Suspense>
        <p className="mt-6 text-center text-sm text-ink-3">{APP.tagline}</p>
      </Card>
    </main>
  )
}
