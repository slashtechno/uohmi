import { NextResponse, type NextRequest } from 'next/server'
import { isValidSession, SESSION_COOKIE } from '@/lib/auth'

// First line of defense: sends signed-out visitors to /login. Admin server actions and route handlers
// check the session again themselves (lib/action.ts), because actions can be posted to any path.
export const PUBLIC_PATHS = [/^\/login$/, /^\/pay\//, /^\/api\/public\//]

export function proxy(req: NextRequest) {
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
