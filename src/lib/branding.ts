// All brand copy and accent colors. Components use the `accent` Tailwind tokens; a tab's page sets
// them to its mode's colors with accentStyle(), and the email template uses the hex values directly.

export const APP = {
  name: 'uohmi',
  tagline: "For when they said they'd pay you back.",
  repoUrl: 'https://github.com/slashtechno/uohmi',
  themeColor: '#c4847a',
} as const

/** Tones that are sent to someone. `onu` is the default: for when family offered to cover it. */
export const TONES = ['onu', 'uohmi'] as const
export type Tone = (typeof TONES)[number]
export const DEFAULT_TONE: Tone = 'onu'

/** A tab's mode: one of the invoice tones, or `memo` (private tracking; never notifies anyone). */
export type Mode = Tone | 'memo'
export const MODES: readonly Mode[] = [...TONES, 'memo']

/**
 * Stored value → mode. Only the literal "memo" is a memo, so a bad cell can never silence an invoice
 * into a memo by accident. `defraymi`/`spotmi`/`onmi` are earlier names of `onu` (migrate with `bun run migrate`).
 */
export function resolveMode(raw: unknown): Mode {
  if (raw === 'memo' || raw === 'uohmi') return raw
  return DEFAULT_TONE
}

export const isMemo = (mode: Mode): mode is 'memo' => mode === 'memo'

export type EmailEvent = 'opened' | 'items-added' | 'finalized' | 'reminder' | 'cancelled' | 'link-updated' | 'merged'

interface ToneBrand {
  name: string
  /** Shown when choosing the tone. */
  pickerLabel: string
  pickerHint: string
  payPageTagline: string
  /** The pay page's heading when the tab has no title. */
  untitled: string
  paidMessage: string
  emailOpener: string
  emailIntro: Record<EmailEvent, (latest: string) => string>
  emailFooter: string
  accent: { base: string; dark: string; bg: string }
}

const sharedIntro = {
  'items-added': (latest: string) => `Just added: ${latest}. Running total below.`,
  cancelled: () => "This tab has been cancelled. You're all clear.",
  'link-updated': () => 'Your payment link has been updated. Use the button below.',
  merged: () => 'Two tabs rolled into one. Updated total below.',
}

export const TONE_BRANDS: Record<Tone, ToneBrand> = {
  onu: {
    name: 'onu',
    pickerLabel: 'onu',
    pickerHint: 'They offered to cover it',
    payPageTagline: 'Just keeping track, nothing serious.',
    untitled: 'Your tab',
    paidMessage: 'Paid, appreciate it!',
    emailOpener: 'A quick rundown of the costs.',
    emailIntro: {
      ...sharedIntro,
      opened: () => 'Adding this up as it comes together. Settle whenever works.',
      finalized: () => "That's the full total, nothing more coming.",
      reminder: () => "Friendly nudge: this one's still open.",
    },
    emailFooter: 'Sent via onu, because I might forget.',
    accent: { base: '#7a9cc4', dark: '#5e7ea8', bg: '#eef3fb' },
  },
  uohmi: {
    name: 'uohmi',
    pickerLabel: 'uohmi',
    pickerHint: 'You fronted it',
    payPageTagline: 'A legally questionable record of kindness.',
    untitled: 'The damage',
    paidMessage: "Settled. You're free. Your conscience is clean.",
    emailOpener: 'A precise account of the damage.',
    emailIntro: {
      ...sharedIntro,
      opened: () => "I'll add expenses as they come. Pay when convenient.",
      finalized: () => "That's everything. No more surprises.",
      reminder: () => 'Just checking in. The debt remains.',
    },
    emailFooter: 'Sent via uohmi: memory is fallible, receipts are not.',
    accent: { base: '#c4847a', dark: '#a8685e', bg: '#fdf0ee' },
  },
}

export const MEMO_BRAND = {
  accent: { base: '#7f9a74', dark: '#5f7a55', bg: '#eef3ea' },
} as const

/** CSS variables that recolor the accent tokens inside an element for a tab's mode. */
export function accentStyle(mode: Mode): React.CSSProperties {
  const { base, dark, bg } = isMemo(mode) ? MEMO_BRAND.accent : TONE_BRANDS[mode].accent
  return { '--accent': base, '--accent-dark': dark, '--accent-bg': bg } as React.CSSProperties
}

/** Header wordmark: every tone, in its own accent. */
export const WORDMARK: readonly Tone[] = ['uohmi', 'onu']
