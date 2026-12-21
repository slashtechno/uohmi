import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { listFactors } from '@/lib/sign-in'
import { PasskeysCard, TotpCard } from './SecurityCards'

export const metadata: Metadata = { title: 'Security' }
export const dynamic = 'force-dynamic'

export default async function SecurityPage() {
  const factors = await listFactors()
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 md:py-12">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-accent"><ArrowLeft className="size-4" />Dashboard</Link>
      <h1 className="font-serif text-2xl font-bold text-ink">Security</h1>
      <PasskeysCard passkeys={factors.passkeys} />
      <TotpCard enabled={factors.totp} />
      <p className="text-sm text-ink-3">
        Locked out? Each sign-in method is a row in the Credentials sheet of your database: delete a row to remove it.
        Changing SESSION_SECRET signs out every device.
      </p>
    </main>
  )
}
