import type { Metadata } from 'next'
import { DEFAULT_TONE, resolveMode } from '@/lib/branding'
import { NewTabForm } from './NewTabForm'

export const metadata: Metadata = { title: 'New' }

export default async function NewTabPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams
  return <NewTabForm initialMode={mode ? resolveMode(mode) : DEFAULT_TONE} />
}
