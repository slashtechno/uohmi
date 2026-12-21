import { createOpenAI } from '@ai-sdk/openai'
import { generateText, Output, type LanguageModel } from 'ai'
import { z } from 'zod'
import { env } from './env'
import { formatMoney } from './format'
import type { MediaType } from './files'

// merchant and date aren't stored: asking for them makes the model identify the payee and the
// purchase, which gives better titles and names for generic lines.
const receiptSchema = z.object({
  merchant: z.string().nullable().describe('Short, recognizable common name of the business, without store numbers or legal suffixes; null if none is shown.'),
  date: z.string().nullable().describe('Date of the purchase as YYYY-MM-DD, or null if none is shown.'),
  currency: z.string().nullable().describe('3-letter ISO 4217 currency code of the amounts, or null if unclear.'),
  title: z.string().describe('A label for this expense under 60 characters: what was bought and where, e.g. "Dinner at Joe\'s Pizza", "Groceries from Trader Joe\'s", "Uber to SFO".'),
  totalCents: z.number().int().describe('The final amount actually charged, exactly as printed (grand total / amount paid), in cents.'),
  items: z.array(z.object({
    description: z.string(),
    amountCents: z.number().int().describe('Line total in cents, e.g. 1250 for $12.50. Never negative.'),
  })),
})

// All extraction rules live here, in one place, so they can't contradict each other.
const INSTRUCTIONS = `You extract expense line items from receipts for an expense-splitting app. The item amounts must add up to the final amount charged (totalCents).

- List each purchased item with its line total, including the quantity in the description if it's more than one.
- Tax, fees and tip printed as their own lines are items too, labelled as on the receipt. If prices already include tax, don't add a tax item.
- Don't list subtotals, totals or payment/tender rows. Amounts are never negative: fold a discount into the line it applies to.
- Each description must be understandable on its own next to items from other receipts. If a line is generic, name it from the merchant and what was bought.
- Keep descriptions short and in normal capitalization. Leave out SKUs, order numbers, addresses and words like "assorted" or "misc".`

function model(): LanguageModel {
  const e = env()
  if (e.OPENAI_BASE_URL) {
    return createOpenAI({ baseURL: e.OPENAI_BASE_URL, apiKey: e.OPENAI_API_KEY ?? 'unused' })(e.OPENAI_MODEL ?? 'gemma4:e2b')
  }
  if (!e.AI_GATEWAY_API_KEY && !process.env.VERCEL_OIDC_TOKEN) throw new UnsupportedReceiptError('Receipt parsing is not set up (no AI_GATEWAY_API_KEY).')
  return 'openai/gpt-5-nano'
}

/** A failure whose message is safe to show (provider errors stay in the server log). */
export class UnsupportedReceiptError extends Error {}

export interface ParsedReceipt {
  items: { description: string; amountCents: number }[]
  title: string
  warnings: string[]
}

const sum = (items: { amountCents: number }[]) => items.reduce((n, i) => n + i.amountCents, 0)
const mismatched = (r: z.infer<typeof receiptSchema>) => r.totalCents > 0 && Math.abs(sum(r.items) - r.totalCents) > 1

export async function parseReceipt(file: ArrayBuffer, mediaType: MediaType): Promise<ParsedReceipt> {
  const isPdf = mediaType === 'application/pdf'
  if (isPdf && env().OPENAI_BASE_URL) {
    throw new UnsupportedReceiptError("PDF receipts aren't supported with a custom OPENAI_BASE_URL model; upload an image instead.")
  }

  const run = async (correction?: string) => {
    const { output } = await generateText({
      model: model(),
      system: INSTRUCTIONS,
      output: Output.object({ schema: receiptSchema }),
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: `Extract the line items from this receipt.${correction ? `\n\n${correction}` : ''}` },
          isPdf ? { type: 'file', data: file, mediaType } : { type: 'image', image: file, mediaType },
        ],
      }],
    })
    return output
  }

  let out = await run()
  // Self-check against the printed total; retry once with the discrepancy spelled out.
  if (mismatched(out)) {
    out = await run(
      `A previous attempt returned items adding up to ${formatMoney(sum(out.items))}, but the final amount charged is ${formatMoney(out.totalCents)}. ` +
      'Re-read the receipt and fix the items so they add up to the amount charged.',
    )
  }

  const warnings: string[] = []
  if (mismatched(out)) {
    warnings.push(`Items add up to ${formatMoney(sum(out.items))} but the receipt total is ${formatMoney(out.totalCents)}. Check tax, tip or discounts.`)
  }
  const currency = out.currency?.toUpperCase()
  if (currency && currency !== 'USD') warnings.push(`Amounts are in ${currency}; they were imported as dollars without conversion.`)

  return {
    // Keep any stray discount line: dropping it would push the imported items past the checked total.
    items: out.items.filter(i => i.amountCents !== 0 && i.description.trim()),
    title: out.title.trim(),
    warnings,
  }
}
