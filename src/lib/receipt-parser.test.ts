import { expect, mock, test } from 'bun:test'

// The model call is faked. What's tested is the deterministic part: how transcribed lines become
// items, and the total check with its one retry.
const outputs: unknown[] = []
const calls: string[] = []
mock.module('ai', () => ({
  Output: { object: () => ({}) },
  generateText: async ({ messages }: { messages: { content: { type: string; text?: string }[] }[] }) => {
    calls.push(messages[0].content[0].text ?? '')
    return { output: outputs.shift() }
  },
}))
process.env.AI_GATEWAY_API_KEY = 'test'
const { parseReceipt, toItems } = await import('./receipt-parser')

type Kind = 'item' | 'refund' | 'discount' | 'tax' | 'tip' | 'fee'
const line = (kind: Kind, description: string, amountCents: number, appliesTo: number | null = null) => ({ kind, description, amountCents, appliesTo })
const receipt = (lines: ReturnType<typeof line>[], totalCents: number, currency = 'USD') =>
  ({ merchant: 'Cafe', date: null, currency, title: 'Lunch at Cafe', severalTransactions: false, lines, totalCents })
const total = (items: { amountCents: number }[]) => items.reduce((s, i) => s + i.amountCents, 0)

test('signs come from the kind, not from how the model wrote the amount', () => {
  const items = toItems([line('item', 'Salad', -1450), line('refund', 'Returned mug', 1200), line('tax', 'Tax', -138), line('tip', 'Tip', 261)])
  expect(items).toEqual([
    { description: 'Salad', amountCents: 1450 },
    { description: 'Returned mug', amountCents: -1200 },
    { description: 'Tax', amountCents: 138 },
    { description: 'Tip', amountCents: 261 },
  ])
})

test('an item discount folds into its item; an order discount spreads across items to the cent', () => {
  const items = toItems([
    line('item', 'Salad', 1450), line('item', 'Lager (2x)', 1600), line('discount', 'Happy hour', -400, 1),
    line('item', 'Bread', 600), line('discount', 'Coupon (15% off)', 975), line('tax', 'Tax (9.5%)', 525),
  ])
  expect(items.map(i => i.description)).toEqual(['Salad', 'Lager (2x)', 'Bread', 'Tax (9.5%)'])
  expect(items.every(i => i.amountCents > 0)).toBe(true)
  expect(items[1].amountCents).toBeLessThan(1200)                // folded, then took its share of the coupon
  expect(total(items)).toBe(1450 + 1600 - 400 + 600 - 975 + 525) // nothing lost to rounding
})

test('a discount pointing at the wrong line, or with nothing to spread over, is kept order-wide', () => {
  expect(total(toItems([line('item', 'Salad', 500), line('discount', 'Promo', 800, 0), line('item', 'Steak', 3000)]))).toBe(2700)
  expect(toItems([line('fee', 'Delivery', 300), line('discount', 'Promo', 100)])).toEqual([
    { description: 'Delivery', amountCents: 300 },
    { description: 'Discount', amountCents: -100 },
  ])
})

test('a total mismatch is retried once with the discrepancy, then accepted when fixed', async () => {
  calls.length = 0
  outputs.push(
    receipt([line('item', 'A', 1000), line('item', 'B', 500)], 1700),
    receipt([line('item', 'A', 1000), line('item', 'B', 500), line('tax', 'Tax', 200)], 1700),
  )
  const result = await parseReceipt(new ArrayBuffer(1), 'image/png')
  expect(calls).toHaveLength(2)
  expect(calls[1]).toContain('$15.00')
  expect(result.items).toHaveLength(3)
  expect(result.warnings).toEqual([])
})

test('a mismatch that survives the retry, or a foreign currency, comes back as a warning', async () => {
  outputs.push(receipt([line('item', 'A', 1000)], 1700, 'EUR'), receipt([line('item', 'A', 1000)], 1700, 'EUR'))
  const result = await parseReceipt(new ArrayBuffer(1), 'image/png')
  expect(result.warnings).toHaveLength(2)
  expect(result.warnings[0]).toContain('$17.00')
  expect(result.warnings[1]).toContain('EUR')
})

test('proof without itemized lines, like a payment screenshot, becomes one item for the amount charged', async () => {
  calls.length = 0
  outputs.push(receipt([], 1175))
  const result = await parseReceipt(new ArrayBuffer(1), 'image/png')
  expect(calls).toHaveLength(1)
  expect(result.items).toEqual([{ description: 'Cafe', amountCents: 1175 }])
  expect(result.warnings).toEqual([])
})
