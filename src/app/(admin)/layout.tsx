import { redirect } from 'next/navigation'
import Link from 'next/link'
import { LogOut, ShieldCheck } from 'lucide-react'
import { isAdmin } from '@/lib/auth'
import { APP } from '@/lib/branding'
import { Button } from '@/components/ui/Button'
import { RefreshButton } from './RefreshButton'
import { signOut } from './actions'

// The proxy already redirects signed-out visitors; this check keeps admin pages safe without it.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) redirect('/login')
  return (
    <>
      {children}
      <footer className="mt-16 border-t border-border">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm">
          <p className="text-ink-2">made with <span className="text-accent">♥</span> and necessity</p>
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm"><a href={APP.repoUrl} target="_blank" rel="noopener noreferrer">GitHub</a></Button>
            <Button asChild variant="ghost" size="sm"><Link href="/security"><ShieldCheck />Security</Link></Button>
            <RefreshButton />
            <form action={signOut}><Button type="submit" variant="ghost" size="sm"><LogOut />Sign out</Button></form>
          </div>
        </div>
      </footer>
    </>
  )
}
