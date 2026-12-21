import { expect, test } from 'bun:test'
import { parseMoney } from './format'

test('parseMoney accepts what people type and rejects the rest', () => {
  expect(parseMoney('12')).toBe(1200)
  expect(parseMoney('$1,234.5')).toBe(123450)
  expect(parseMoney(' 0.07 ')).toBe(7)
  expect(parseMoney('.5')).toBe(50)
  expect(parseMoney('19.999')).toBe(2000)
  for (const bad of ['', '$', 'abc', '1.2.3', '-5', '5e3']) expect(parseMoney(bad)).toBeNull()
})
