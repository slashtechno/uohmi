'use server'
import { redirect } from 'next/navigation'
import { checkPassword, safeNextPath, startSession } from '@/lib/auth'

export async function signIn(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  if (!checkPassword(String(form.get('password') ?? ''))) {
    // Slows guessing; this is the only credential check in the app.
    await new Promise(r => setTimeout(r, 750))
    return { error: 'Wrong password. Try again.' }
  }
  await startSession()
  redirect(safeNextPath(form.get('next')))
}
