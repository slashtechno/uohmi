'use client'
import { useActionState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { Wordmark } from '@/components/Wordmark'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { APP } from '@/lib/branding'
import { signIn } from './actions'

function LoginForm() {
  const next = useSearchParams().get('next') ?? '/'
  const [state, action, pending] = useActionState(signIn, {})
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="Password">
        {id => <Input id={id} name="password" type="password" required autoFocus autoComplete="current-password" />}
      </Field>
      <Notice tone="error">{state.error}</Notice>
      <Button type="submit" variant="primary" size="lg" className="w-full" pending={pending}>Sign in</Button>
    </form>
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
