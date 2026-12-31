import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center md:py-24">
      <p className="mb-4 text-4xl">🤷</p>
      <h1 className="mb-2 font-serif text-2xl font-bold">Not found</h1>
      <p className="mb-6 text-ink-2">This page doesn&apos;t exist. Either the link was replaced, the tab was removed, or you&apos;re lost.</p>
      <Link href="/" className="text-accent underline hover:text-accent-dark">Go home</Link>
    </main>
  )
}
