'use client'
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'

/** Installed as a home-screen app there is no browser reload button, so the footer has one. */
export function RefreshButton() {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <Button variant="ghost" size="sm" onClick={() => start(() => router.refresh())} disabled={pending}>
      <RefreshCw className={pending ? 'animate-spin' : undefined} />Refresh
    </Button>
  )
}
