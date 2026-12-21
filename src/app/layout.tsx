import type { Metadata, Viewport } from 'next'
import { Toaster } from 'sonner'
import { APP } from '@/lib/branding'
import './globals.css'

export const metadata: Metadata = {
  title: { default: APP.name, template: `%s · ${APP.name}` },
  description: APP.tagline,
  appleWebApp: { capable: true, statusBarStyle: 'default', title: APP.name },
  icons: { apple: '/icons/apple-touch-icon.png' },
}

export const viewport: Viewport = { themeColor: APP.themeColor, width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="safe-bottom flex min-h-screen flex-col bg-bg font-serif text-ink antialiased">
        <div className="flex-1">{children}</div>
        <Toaster position="bottom-center" richColors />
      </body>
    </html>
  )
}
