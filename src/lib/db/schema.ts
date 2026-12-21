import { z } from 'zod'
import { resolveMode } from '../branding'

// Table columns. gsdb rejects a write to a field the sheet lacks (400 unknown_columns), and
// `bun run migrate` adds whatever is listed here but missing there, with the types below.
export const TABLES = {
  Tabs: ['id', 'token', 'recipientName', 'recipientEmail', 'status', 'mode', 'notes', 'createdAt', 'closedAt', 'title', 'deletedAt', 'lastRemindedAt'],
  Items: ['id', 'tabId', 'description', 'amountCents', 'createdAt', 'date'],
  Payments: ['id', 'tabId', 'amountCents', 'method', 'confirmed', 'senderNote', 'createdAt'],
  Files: ['id', 'tabId', 'key', 'name', 'createdAt', 'sha256', 'purchasedOn', 'totalCents'],
  /** One row per housekeeping task (id is its name): when it last started. See lib/housekeeping.ts. */
  Housekeeping: ['id', 'lastRunAt'],
  /** Sign-in factors: one row per passkey (id = its credential ID), and a row "totp" for the authenticator app. */
  Credentials: ['id', 'kind', 'name', 'secret', 'publicKey', 'counter', 'transports', 'createdAt', 'lastUsedAt'],
  /**
   * Rate-limited events every server instance must see, one row each (key "login": a failed sign-in).
   * Rows are appended, never updated, so concurrent requests can't lose a count.
   */
  Throttles: ['id', 'key', 'at'],
} as const satisfies Record<string, readonly string[]>

export type Table = keyof typeof TABLES

/** Columns gsdb should type; the rest stay text. Typed columns also convert old text cells on read. */
export const COLUMN_TYPES: Partial<Record<Table, Record<string, 'number' | 'boolean'>>> = {
  Items: { amountCents: 'number' },
  Payments: { amountCents: 'number', confirmed: 'boolean' },
  Files: { totalCents: 'number' },
  Credentials: { counter: 'number' },
}

// null, undefined and "" all mean "unset" (gsdb returns null; the local driver and old sheet rows
// may have ""). Numbers and booleans may arrive as text from cells written before columns were typed.
const text = z.preprocess(v => (v == null ? '' : String(v)), z.string())
const optionalText = z.preprocess(v => (v == null || v === '' ? undefined : String(v)), z.string().optional())
const cents = z.preprocess(v => (typeof v === 'string' ? Number(v) : v), z.number().int())
const bool = z.preprocess(v => String(v).toUpperCase() === 'TRUE', z.boolean())

const TAB_STATUSES = ['OPEN', 'CLOSED', 'PAID', 'FORGIVEN'] as const
export type TabStatus = (typeof TAB_STATUSES)[number]

export const PAYMENT_METHODS = ['CASH', 'ZELLE', 'OTHER'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = { CASH: 'Cash', ZELLE: 'Zelle', OTHER: 'Other' }

export const tabRow = z.object({
  id: text,
  token: text,
  title: optionalText,
  recipientName: optionalText,
  recipientEmail: optionalText,
  status: z.enum(TAB_STATUSES),
  mode: z.unknown().transform(resolveMode),
  notes: optionalText,
  createdAt: text,
  closedAt: optionalText,
  /** Set when deleted; the tab is hidden, can be restored, and is purged after DELETED_TAB_RETENTION_MS. */
  deletedAt: optionalText,
  lastRemindedAt: optionalText,
})

export const itemRow = z.object({
  id: text,
  tabId: text,
  description: text,
  amountCents: cents,
  createdAt: text,
  /** YYYY-MM-DD of the purchase, when it came from a receipt. */
  date: optionalText,
})

export const paymentRow = z.object({
  id: text,
  tabId: text,
  amountCents: cents,
  method: z.enum(PAYMENT_METHODS).catch('OTHER'),
  confirmed: bool,
  senderNote: optionalText,
  createdAt: text,
})

export const fileRow = z.object({
  id: text,
  tabId: text,
  key: text,
  name: optionalText,
  createdAt: text,
  // For spotting the same receipt twice: the file's hash, and what the parser read from it.
  sha256: optionalText,
  purchasedOn: optionalText,
  totalCents: z.preprocess(v => (v == null || v === '' ? undefined : Number(v)), z.number().int().optional()),
})

export const housekeepingRow = z.object({
  id: text,
  lastRunAt: text,
})

const count = z.preprocess(v => (v == null || v === '' ? 0 : Number(v)), z.number().int())

export const credentialRow = z.object({
  id: text,
  kind: z.enum(['passkey', 'totp']),
  name: optionalText,
  /** TOTP only: the base32 secret. */
  secret: optionalText,
  /** Passkeys only: the public key (base64url), signature counter and transports (comma-separated). */
  publicKey: optionalText,
  counter: count,
  transports: optionalText,
  createdAt: text,
  lastUsedAt: optionalText,
})

export const throttleRow = z.object({
  id: text,
  key: text,
  at: text,
})

export type Tab = z.infer<typeof tabRow>
export type Item = z.infer<typeof itemRow>
export type Payment = z.infer<typeof paymentRow>
export type Attachment = z.infer<typeof fileRow>
export type Credential = z.infer<typeof credentialRow>
export type Throttle = z.infer<typeof throttleRow>

/** Parses rows, naming the table and row id in the error so a bad cell is easy to find in the sheet. */
export function parseRows<T>(table: Table, parser: z.ZodType<T>, rows: Record<string, unknown>[]): T[] {
  return rows.map(row => {
    const result = parser.safeParse(row)
    if (!result.success) {
      throw new Error(`${table} row ${String(row.id)}: ${result.error.issues.map(i => `${i.path.join('.')} ${i.message}`).join('; ')}`)
    }
    return result.data
  })
}
