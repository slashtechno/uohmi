// Amounts are integer cents in USD throughout the app.

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export const formatMoney = (cents: number) => usd.format(cents / 100)

/** Parses what someone types as an amount ("12", "$1,234.5", "12.345") into cents; null if it isn't one. */
export function parseMoney(input: string): number | null {
  // A leading minus (before or after the $) makes a credit, e.g. "-$5" or "$-5".
  const cleaned = input.trim().replace(/^(-?)\$/, '$1').replace(/,/g, '')
  if (!/^-?\d*\.?\d*$/.test(cleaned) || !/\d/.test(cleaned)) return null
  return Math.round(Number(cleaned) * 100) || 0
}

/** Cents as the plain decimal an amount field shows when editing ("12.50"). */
export const centsToInput = (cents: number) => (cents / 100).toFixed(2)

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' })
const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['minute', 60], ['hour', 60], ['day', 24], ['week', 7], ['month', 4.35], ['year', 12],
]

export function timeAgo(iso: string, now = Date.now()): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return ''
  let value = (then - now) / 1000
  if (Math.abs(value) < 60) return 'just now'
  value /= 60
  for (let i = 1; i < STEPS.length; i++) {
    const [, size] = STEPS[i]
    if (Math.abs(value) < size) return relative.format(Math.round(value), STEPS[i - 1][0])
    value /= size
  }
  return relative.format(Math.round(value), 'year')
}

const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
export const formatDate = (iso: string) => (Number.isNaN(Date.parse(iso)) ? '' : dateFormat.format(new Date(iso)))

// A calendar day ("2026-12-20") has no time zone: formatted as UTC so it never shows as the day before.
const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
/** "Dec 20" for a YYYY-MM-DD day, such as an item's receipt date. */
export const formatDay = (day: string) => (Number.isNaN(Date.parse(day)) ? '' : dayFormat.format(new Date(day)))
