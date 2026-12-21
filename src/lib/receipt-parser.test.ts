import { expect, mock, test } from 'bun:test'

// The model call is faked; what's tested is the sum check and the retry around it.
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
const { parseReceipt } = await import('./receipt-parser')

const receipt = (items: number[], totalCents: number, currency = 'USD') => ({
  merchant: 'Cafe', date: null, currency, title: 'Lunch at Cafe', totalCents,
  items: items.map((amountCents, i) => ({ description: `Item ${i}`, amountCents })),
})

test('a total mismatch is retried once with the discrepancy, then accepted when fixed', async () => {
  calls.length = 0
  outputs.push(receipt([1000, 500], 1700), receipt([1000, 500, 200], 1700))
  const result = await parseReceipt(new ArrayBuffer(1), 'image/png')
  expect(calls).toHaveLength(2)
  expect(calls[1]).toContain('$15.00')
  expect(result.items).toHaveLength(3)
  expect(result.warnings).toEqual([])
})

test('a mismatch that survives the retry, or a foreign currency, comes back as a warning', async () => {
  outputs.push(receipt([1000], 1700, 'EUR'), receipt([1000], 1700, 'EUR'))
  const result = await parseReceipt(new ArrayBuffer(1), 'image/png')
  expect(result.warnings).toHaveLength(2)
  expect(result.warnings[0]).toContain('$17.00')
  expect(result.warnings[1]).toContain('EUR')
})
