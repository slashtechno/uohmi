import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server'
import { isValidSession, SESSION_COOKIE } from '@/lib/auth'
import { runDueTasks } from '@/lib/housekeeping'

// First line of defense: sends signed-out visitors to /login. Admin server actions and route handlers
// check the session again themselves (lib/action.ts), because actions can be posted to any path.
export const PUBLIC_PATHS = [/^\/login$/, /^\/pay\//, /^\/api\/public\//]

export function proxy(req: NextRequest, event: NextFetchEvent) {
  // Any request, signed in or not, gives due background tasks a chance to run once the response is
  // sent. Never at build time, unlike a layout's after().
  event.waitUntil(runDueTasks().catch(e => console.error('housekeeping failed', e)))

  const { pathname, search } = req.nextUrl
  const authed = isValidSession(req.cookies.get(SESSION_COOKIE)?.value)

  if (pathname === '/login' && authed) return NextResponse.redirect(new URL('/', req.url))
  if (authed || PUBLIC_PATHS.some(p => p.test(pathname))) return NextResponse.next()

  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const login = new URL('/login', req.url)
  login.searchParams.set('next', pathname + search)
  return NextResponse.redirect(login)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon\\.ico|manifest\\.webmanifest|icons/).*)'],
}
