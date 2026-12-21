import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Notice } from '@/components/ui/Notice'
import { hasRecentSignIn, listFactors, relyingParty } from '@/lib/sign-in'
import { PasskeysCard, SignInAgain, TotpCard } from './SecurityCards'

export const metadata: Metadata = { title: 'Security' }
export const dynamic = 'force-dynamic'

export default async function SecurityPage() {
  const [factors, recent] = await Promise.all([listFactors(), hasRecentSignIn()])
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 md:py-12">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-accent"><ArrowLeft className="size-4" />Dashboard</Link>
      <h1 className="font-serif text-2xl font-bold text-ink">Security</h1>
      {!recent && (
        <Notice tone="accent">
          <p>To add or remove sign-in methods, sign in again. It&apos;s been more than 15 minutes, and this keeps a stolen session from adding its own.</p>
          <SignInAgain />
        </Notice>
      )}
      <PasskeysCard passkeys={factors.passkeys} host={relyingParty().rpID} canChange={recent} />
      <TotpCard enabled={factors.totp} hasPasskeys={factors.passkeys.length > 0} canChange={recent} />
      <section className="space-y-2 text-sm text-ink-2">
        <h2 className="font-medium text-ink">If you lose a device</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Lost the authenticator app:</strong> sign in with a passkey, then turn the app off above with that passkey.</li>
          <li><strong>Lost a passkey:</strong> sign in with the password and a code, then remove the passkey above.</li>
          <li><strong>Lost both:</strong> in your database, delete the <code>totp</code> row from the Credentials sheet. Then the password alone signs in.</li>
          <li><strong>Too many wrong tries:</strong> password sign-in pauses for 15 minutes. Passkeys still work.</li>
        </ul>
        <p className="text-ink-3">To sign out every device, change SESSION_SECRET in Vercel and redeploy.</p>
      </section>
    </main>
  )
}
