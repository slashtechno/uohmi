// Shared test environment: the local driver in a throwaway directory, no email or push providers.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

process.chdir(mkdtempSync(path.join(tmpdir(), 'uohmi-test-')))
Object.assign(process.env, {
  GSDB_URL: 'local',
  ADMIN_PASSWORD: 'test-password',
  SESSION_SECRET: 'test-session-secret-0123456789',
  RESEND_API_KEY: '',
  NTFY_TOPIC: '',
})
