import { after } from 'next/server'
import { redirect } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { isAdmin } from '@/lib/auth'
import { runDueTasks } from '@/lib/housekeeping'
import { APP } from '@/lib/branding'
import { Button } from '@/components/ui/Button'
import { RefreshButton } from './RefreshButton'
import { signOut } from './actions'

// The proxy already redirects signed-out visitors; this check keeps admin pages safe without it.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) redirect('/login')
  after(() => runDueTasks().catch(e => console.error('housekeeping failed', e)))
  return (
    <>
      {children}
      <footer className="mt-16 border-t border-border">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm">
          <p className="text-ink-2">made with <span className="text-accent">♥</span> and necessity</p>
          <div className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm"><a href={APP.repoUrl} target="_blank" rel="noopener noreferrer">GitHub</a></Button>
            <RefreshButton />
            <form action={signOut}><Button type="submit" variant="ghost" size="sm"><LogOut />Sign out</Button></form>
          </div>
        </div>
      </footer>
    </>
  )
}
