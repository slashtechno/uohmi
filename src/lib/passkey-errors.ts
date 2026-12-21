// Client-side: what to tell someone when the browser's passkey prompt fails.

/** "Cancelled" and "failed" read differently, and the real cause goes to the console for debugging. */
export function passkeyError(error: unknown, attempted: string): string {
  console.error(error)
  if (error instanceof Error && (error.name === 'NotAllowedError' || (error as { code?: string }).code === 'ERROR_CEREMONY_ABORTED')) {
    return `${attempted} cancelled, or the prompt timed out.`
  }
  if ((error as { code?: string }).code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return 'This device or password manager already has a passkey here.'
  return `${attempted} failed: ${error instanceof Error ? error.message : String(error)}`
}
