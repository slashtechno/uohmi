import { z } from 'zod'

// Every server env var the app reads, validated once on first use. `.env.example` documents them.
const blankToUndefined = (v: unknown) => (v === '' ? undefined : v)
const optional = z.preprocess(blankToUndefined, z.string().optional())

const schema = z.object({
  // Unset (or "local") selects the file-backed dev driver in .data/; production requires a real GSDB.
  GSDB_URL: optional,
  GSDB_APP_ID: optional,
  GSDB_API_KEY: optional,

  ADMIN_PASSWORD: z.string().min(1, 'ADMIN_PASSWORD is required'),
  SESSION_SECRET: z.string().min(1, 'SESSION_SECRET is required (openssl rand -hex 32)'),

  RESEND_API_KEY: optional,
  RESEND_FROM_EMAIL: optional,
  ADMIN_BCC_EMAIL: optional,
  REPLY_TO_EMAIL: optional,

  NTFY_TOPIC: optional,
  NTFY_INCLUDE_PII: z.preprocess(blankToUndefined, z.enum(['true', 'false']).default('false')).transform(v => v === 'true'),

  AI_GATEWAY_API_KEY: optional,
  RECEIPT_MODEL: optional,
  OPENAI_BASE_URL: optional,
  OPENAI_API_KEY: optional,
  OPENAI_MODEL: optional,

  NEXT_PUBLIC_APP_URL: optional,
  VERCEL_PROJECT_PRODUCTION_URL: optional,
  VERCEL_URL: optional,
  PORT: optional,
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
})

type Env = z.infer<typeof schema>

let cached: Env | undefined

export function env(): Env {
  if (cached) return cached
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map(i => `  ${i.path.join('.')}: ${i.message}`).join('\n')
    throw new Error(`Invalid environment (see .env.example):\n${problems}`)
  }
  const e = parsed.data
  const local = !e.GSDB_URL || e.GSDB_URL === 'local'
  if (local && e.NODE_ENV === 'production') throw new Error('GSDB_URL is required in production')
  if (!local && (!e.GSDB_APP_ID || !e.GSDB_API_KEY)) throw new Error('GSDB_APP_ID and GSDB_API_KEY are required with GSDB_URL')
  if (e.RESEND_API_KEY && !e.RESEND_FROM_EMAIL) throw new Error('RESEND_FROM_EMAIL is required with RESEND_API_KEY')
  // A warning, not an error: an existing deployment with a short secret should keep working.
  if (e.SESSION_SECRET.length < 16) console.warn('SESSION_SECRET is short; use a long random value (openssl rand -hex 32).')
  return (cached = e)
}

export const usesLocalDriver = () => !env().GSDB_URL || env().GSDB_URL === 'local'

export function appUrl(): string {
  const e = env()
  if (e.NEXT_PUBLIC_APP_URL) return e.NEXT_PUBLIC_APP_URL.replace(/\/$/, '')
  if (e.VERCEL_PROJECT_PRODUCTION_URL) return `https://${e.VERCEL_PROJECT_PRODUCTION_URL}`
  if (e.VERCEL_URL) return `https://${e.VERCEL_URL}`
  return `http://localhost:${e.PORT ?? 3000}`
}
