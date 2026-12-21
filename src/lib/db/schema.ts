import { z } from 'zod'
import { resolveMode } from '../branding'

// Table columns. The GSDB driver refuses to write a field missing from the sheet
// (GSDB would drop it silently), and `bun run migrate` adds whatever is listed here but missing there.
export const TABLES = {
  Tabs: ['id', 'token', 'recipientName', 'recipientEmail', 'status', 'mode', 'notes', 'createdAt', 'closedAt', 'title'],
  Items: ['id', 'tabId', 'description', 'amountCents', 'createdAt'],
  Payments: ['id', 'tabId', 'amountCents', 'method', 'confirmed', 'senderNote', 'createdAt'],
  Files: ['id', 'tabId', 'key', 'name', 'createdAt'],
} as const satisfies Record<string, readonly string[]>

export type Table = keyof typeof TABLES

// A cell that was never written can come back as null, undefined or "" depending on its position in
// the row (GSDB fills only cells past a row's last value with null), so all three mean "unset".
const text = z.preprocess(v => (v == null ? '' : String(v)), z.string())
const optionalText = z.preprocess(v => (v == null || v === '' ? undefined : String(v)), z.string().optional())
const cents = z.preprocess(v => (typeof v === 'string' ? Number(v) : v), z.number().int())
const bool = z.preprocess(v => String(v).toUpperCase() === 'TRUE', z.boolean())

export const TAB_STATUSES = ['OPEN', 'CLOSED', 'PAID', 'FORGIVEN'] as const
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
})

export const itemRow = z.object({
  id: text,
  tabId: text,
  description: text,
  amountCents: cents,
  createdAt: text,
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
})

export type Tab = z.infer<typeof tabRow>
export type Item = z.infer<typeof itemRow>
export type Payment = z.infer<typeof paymentRow>
export type Attachment = z.infer<typeof fileRow>

/** Parses rows, naming the table and row id in the error so a bad cell is easy to find in the sheet. */
export function parseRows<T>(table: Table, parser: z.ZodType<T>, rows: Record<string, unknown>[]): T[] {
  return rows.map(row => {
    const result = parser.safeParse(row)
    if (!result.success) {
      throw new Error(`${table} row ${String(row.id ?? row._row)}: ${result.error.issues.map(i => `${i.path.join('.')} ${i.message}`).join('; ')}`)
    }
    return result.data
  })
}
