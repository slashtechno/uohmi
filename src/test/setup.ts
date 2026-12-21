// Shared test environment: the local driver in a throwaway directory. Email has no provider, so it's
// written to .data/emails there; push is configured so tests can see it attempted (they stub fetch).
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

process.chdir(mkdtempSync(path.join(tmpdir(), 'uohmi-test-')))
Object.assign(process.env, {
  GSDB_URL: 'local',
  ADMIN_PASSWORD: 'test-password',
  SESSION_SECRET: 'test-session-secret-0123456789',
  RESEND_API_KEY: '',
  NTFY_TOPIC: 'uohmi-test',
})
