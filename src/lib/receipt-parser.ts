import { createOpenAI } from '@ai-sdk/openai'
import { generateText, Output, type LanguageModel } from 'ai'
import { z } from 'zod'
import { env } from './env'
import { formatMoney } from './format'
import type { MediaType } from './files'

// The model only transcribes what's printed, typing each line. Every rule about signs, discounts and
// what becomes an item lives in `toItems` below, so the result doesn't depend on the model's judgment.
const LINE_KINDS = ['item', 'refund', 'discount', 'tax', 'tip', 'fee'] as const

const receiptSchema = z.object({
  // Asking for the merchant and date also makes the model identify the purchase, which gives better
  // titles and names for generic lines. The date is kept, to date items and spot duplicate receipts.
  merchant: z.string().nullable().describe('Short, recognizable common name of the business, without store numbers or legal suffixes; null if none is shown.'),
  date: z.string().nullable().describe('Date of the purchase as YYYY-MM-DD, or null if none is shown.'),
  currency: z.string().nullable().describe('3-letter ISO 4217 currency code of the amounts, or null if unclear.'),
  title: z.string().describe('A label for this expense under 60 characters: what was bought and where, e.g. "Dinner at Joe\'s Pizza", "Groceries from Trader Joe\'s", "Uber to SFO".'),
  severalTransactions: z.boolean().describe('true if the image shows several separate purchases, such as a list of bank or card transactions.'),
  lines: z.array(z.object({
    kind: z.enum(LINE_KINDS).describe('item: something purchased. refund: an item returned or refunded. discount: a coupon, promotion, markdown or other reduction. tax: sales tax, VAT, GST. tip: tip or gratuity. fee: service charge, delivery, bag or other fee.'),
    description: z.string(),
    amountCents: z.number().int().describe('The amount printed on this line in cents, as a positive number even if printed with a minus sign or in parentheses.'),
    appliesTo: z.number().int().nullable().describe('Discounts only: the 0-based index in `lines` of the one item this discount is printed under or names. null for a discount on the whole order, and for every other kind.'),
  })),
  totalCents: z.number().int().describe('The final amount actually charged, exactly as printed (grand total / amount paid), in cents.'),
})

type Receipt = z.infer<typeof receiptSchema>

const INSTRUCTIONS = `You transcribe proof of purchase for an expense-splitting app: receipts, invoices, and screenshots of payment, card, wallet or bank app transactions. Report what is shown; don't calculate or adjust anything.

- If it isn't itemized (a payment confirmation or a single transaction), report the amount charged as one item line, described as what was bought or from whom, and as the total. Balances, available credit, credit limits, cashback and rewards are not purchases: ignore them.
- If it shows several separate transactions, transcribe only the one shown in detail or, in a list, the first, and set \`severalTransactions\`.
- One entry in \`lines\` per printed line that has an amount, in printed order, typed by \`kind\`. Include every discount, tax, tip and fee line.
- Skip subtotals, totals, balance, change and payment/tender rows (cash, card, "amount paid").
- If prices already include tax and tax is only noted (e.g. "incl. VAT"), don't add a tax line.
- Item descriptions must be understandable on their own next to items from other receipts: name generic lines from the merchant and what was bought. Include the quantity if more than one. Keep them short, in normal capitalization, without SKUs, codes or words like "assorted".
- Discount, tax, tip and fee descriptions: as printed, cleaned up (e.g. "Tax (9.5%)", "Coupon (15% off)").`

// Picked by running gen-test-receipt.py variants through the free-tier vision models (Dec 2026):
// as accurate as gpt-5-nano on them, with a median of 4s against 10s.
export const DEFAULT_RECEIPT_MODEL = 'openai/gpt-5.4-nano'

/** Which model reads receipts: `RECEIPT_MODEL` picks any AI Gateway model; OPENAI_BASE_URL a local one. */
function model(): LanguageModel {
  const e = env()
  if (e.OPENAI_BASE_URL) {
    return createOpenAI({ baseURL: e.OPENAI_BASE_URL, apiKey: e.OPENAI_API_KEY ?? 'unused' })(e.OPENAI_MODEL ?? 'gemma4:e2b')
  }
  if (!e.AI_GATEWAY_API_KEY && !process.env.VERCEL_OIDC_TOKEN) throw new UnsupportedReceiptError('Receipt parsing is not set up (no AI_GATEWAY_API_KEY).')
  return e.RECEIPT_MODEL ?? DEFAULT_RECEIPT_MODEL
}

/** A failure whose message is safe to show (provider errors stay in the server log). */
export class UnsupportedReceiptError extends Error {}

export interface ParsedItem { description: string; amountCents: number }

export interface ParsedReceipt {
  items: ParsedItem[]
  title: string
  warnings: string[]
  /** YYYY-MM-DD */
  date?: string
  totalCents?: number
}

const sum = (items: { amountCents: number }[]) => items.reduce((n, i) => n + i.amountCents, 0)

/**
 * Turns transcribed lines into tab items:
 * - signs come from the kind (discounts and refunds subtract, everything else adds), whatever the model printed;
 * - a discount on one item is folded into that item's amount;
 * - a discount on the whole order is spread across the items in proportion to their amounts;
 * - tax, tip and fees stay as their own lines.
 * The result always adds up to what the transcribed lines add up to.
 */
export function toItems(lines: Receipt['lines']): ParsedItem[] {
  const LABELS = { item: 'Item', refund: 'Refund', discount: 'Discount', tax: 'Tax', tip: 'Tip', fee: 'Fee' } as const
  // A line without a description keeps its amount (dropping it would change the total) under a plain label.
  const out = lines.map(l => ({
    kind: l.kind,
    description: l.description.trim() || LABELS[l.kind],
    amountCents: l.kind === 'refund' ? -Math.abs(l.amountCents) : Math.abs(l.amountCents),
  }))
  const goods = out.filter(l => l.kind === 'item')
  let orderDiscount = 0
  for (const [i, line] of out.entries()) {
    if (line.kind !== 'discount') continue
    const index = lines[i].appliesTo
    const target = index === null ? undefined : out[index]
    // A discount larger than its item was probably attached to the wrong line: treat it as order-wide.
    if (target?.kind === 'item' && target.amountCents >= line.amountCents) target.amountCents -= line.amountCents
    else orderDiscount += line.amountCents
    line.amountCents = 0
  }
  const base = sum(goods)
  if (orderDiscount > 0 && base > 0) {
    // Largest-remainder rounding, so the shares add up to the discount exactly.
    const exact = goods.map(g => (orderDiscount * g.amountCents) / base)
    const shares = exact.map(Math.floor)
    let left = orderDiscount - shares.reduce((a, b) => a + b, 0)
    for (const i of exact.map((x, i) => i).sort((a, b) => (exact[b] - shares[b]) - (exact[a] - shares[a]))) {
      if (left-- <= 0) break
      shares[i]++
    }
    goods.forEach((g, i) => { g.amountCents -= shares[i] })
  } else if (orderDiscount > 0) {
    out.push({ kind: 'discount', description: 'Discount', amountCents: -orderDiscount })
  }
  return out
    .filter(l => l.amountCents !== 0)
    .map(({ description, amountCents }) => ({ description, amountCents }))
}

/**
 * The receipt's items. When the model read an amount but listed no lines, which happens with
 * non-itemized proof such as a payment screenshot (the one amount looks like a total), that amount
 * becomes a single item rather than an empty import.
 */
function itemsOf(r: Receipt): ParsedItem[] {
  if (r.lines.length === 0 && r.totalCents > 0) return [{ description: r.merchant?.trim() || r.title.trim() || 'Purchase', amountCents: r.totalCents }]
  return toItems(r.lines)
}

const mismatched = (items: ParsedItem[], r: Receipt) => r.totalCents > 0 && Math.abs(sum(items) - r.totalCents) > 1

export async function parseReceipt(file: ArrayBuffer, mediaType: MediaType): Promise<ParsedReceipt> {
  const isPdf = mediaType === 'application/pdf'
  if (isPdf && env().OPENAI_BASE_URL) {
    throw new UnsupportedReceiptError("PDF receipts aren't supported with a custom OPENAI_BASE_URL model; upload an image instead.")
  }
  const languageModel = model()

  const run = async (correction?: string) => {
    const { output } = await generateText({
      model: languageModel,
      system: INSTRUCTIONS,
      output: Output.object({ schema: receiptSchema }),
      // Transcription needs little reasoning; OpenAI's default effort made parses take minutes.
      providerOptions: { openai: { reasoningEffort: 'low' } },
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: `Transcribe this.${correction ? `\n\n${correction}` : ''}` },
          isPdf ? { type: 'file', data: file, mediaType } : { type: 'image', image: file, mediaType },
        ],
      }],
    })
    return output
  }

  let receipt = await run()
  let items = itemsOf(receipt)
  // The lines should account for the printed total; if not, one was probably misread or missed.
  if (mismatched(items, receipt)) {
    receipt = await run(
      `A previous transcription's lines came to ${formatMoney(sum(items))} after discounts, but the receipt's total is ${formatMoney(receipt.totalCents)}. ` +
      'Re-read every line, including discounts, tax, tip and fees, and check each amount and kind.',
    )
    items = itemsOf(receipt)
  }

  const warnings: string[] = []
  if (mismatched(items, receipt)) {
    warnings.push(`Items add up to ${formatMoney(sum(items))} but the receipt total is ${formatMoney(receipt.totalCents)}. Check tax, tip or discounts.`)
  }
  if (receipt.severalTransactions) warnings.push(`This shows several transactions; only "${receipt.title.trim()}" was read. Crop to the one you want.`)
  const currency = receipt.currency?.toUpperCase()
  if (currency && currency !== 'USD') warnings.push(`Amounts are in ${currency}; they were imported as dollars without conversion.`)

  return {
    items,
    title: receipt.title.trim(),
    warnings,
    date: receipt.date && /^\d{4}-\d{2}-\d{2}$/.test(receipt.date) ? receipt.date : undefined,
    totalCents: receipt.totalCents > 0 ? receipt.totalCents : undefined,
  }
}
