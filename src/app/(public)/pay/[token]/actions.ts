'use server'
import { z } from 'zod'
import { publicAction } from '@/lib/action'
import { PAYMENT_METHODS } from '@/lib/db'
import { pushAdmin } from '@/lib/notify'
import * as tabs from '@/lib/tabs'

const claim = z.object({
  token: z.string().min(1).max(64),
  amountCents: z.number().int().positive('Enter an amount above $0.').max(100_000_000, 'That amount is too large.'),
  method: z.enum(PAYMENT_METHODS),
  note: z.string().trim().max(500).optional().transform(v => v || undefined),
})

/** A payer reports a payment; it shows as pending until the admin confirms it. */
export const claimPayment = publicAction(async (input: z.input<typeof claim>) => {
  const { token, ...payment } = claim.parse(input)
  const tab = await tabs.claimPayment(token, payment)
  await pushAdmin.paymentClaimed(tab, payment.amountCents, payment.method)
  return { message: 'Payment noted, thank you!' }
})
