import { Body, Button, Column, Container, Head, Hr, Html, Preview, Row, Section, Text } from 'react-email'
import { TONE_BRANDS, type EmailEvent, type Tone } from '@/lib/branding'
import { formatMoney, plural } from '@/lib/format'

// Email clients ignore CSS variables and most of flexbox, so this uses literal colors and tables.
const INK = '#2c2825'
const INK_2 = '#7c6e67'
const INK_3 = '#b0a197'
const BORDER = '#e5ddd6'
const DUE = '#a04030'
const PAID = '#2a7a4a'

export interface TabEmailProps {
  event: EmailEvent
  tone: Tone
  recipientName: string
  title?: string
  notes?: string
  items: { description: string; amountCents: number }[]
  total: number
  balance: number
  attachmentCount: number
  /** What was just added, for `items-added`. */
  latest?: string
  /** For `merged`: whether the payer had a link to the tab that was merged away. */
  replacedLink?: boolean
  payUrl: string
}

const amountRow = (label: string, value: string, style: { label?: object; value?: object } = {}) => (
  <Row>
    <Column><Text style={{ margin: '6px 0', fontSize: '15px', ...style.label }}>{label}</Text></Column>
    <Column align="right"><Text style={{ margin: '6px 0', fontSize: '15px', whiteSpace: 'nowrap', ...style.value }}>{value}</Text></Column>
  </Row>
)

export function TabEmail(props: TabEmailProps) {
  const { event, tone, recipientName, title, notes, items, total, balance, attachmentCount, latest, replacedLink, payUrl } = props
  const brand = TONE_BRANDS[tone]
  const intro = brand.emailIntro[event](latest ?? '')
  const partial = balance > 0 && balance < total
  const note = notes && (
    <Section style={{ margin: '24px 0 0', padding: '12px 16px', backgroundColor: brand.accent.bg, borderRadius: '8px' }}>
      <Text style={{ margin: 0, fontSize: '14px', color: brand.accent.dark, fontStyle: 'italic' }}>&ldquo;{notes}&rdquo;</Text>
    </Section>
  )
  const footnote = (text: string) => (
    <Text style={{ margin: '24px 0 0', fontSize: '13px', color: INK_3, textAlign: 'center' }}>{text}</Text>
  )

  return (
    <Html lang="en">
      <Head />
      <Preview>{intro}</Preview>
      <Body style={{ margin: 0, fontFamily: 'Georgia, "Times New Roman", serif', backgroundColor: '#faf8f5', color: INK }}>
        <Container style={{ maxWidth: '560px', margin: '0 auto', padding: '32px 16px' }}>
          <Section style={{ backgroundColor: '#ffffff', borderRadius: '12px', padding: '28px', border: `1px solid ${BORDER}` }}>
            <Text style={{ margin: '0 0 12px', fontSize: '22px', fontWeight: 'bold', color: brand.accent.base }}>{brand.name}</Text>
            <Text style={{ margin: '0 0 8px', fontSize: '16px', lineHeight: '1.6' }}>Hi {recipientName},</Text>
            <Text style={{ margin: '0 0 20px', fontSize: '16px', lineHeight: '1.6' }}>{intro}</Text>

            {event === 'cancelled' ? (
              <>
                <Text style={{ fontSize: '15px', lineHeight: '1.6' }}>
                  The invoice{title ? ` for ${title}` : ''} has been cancelled, so there&apos;s nothing to pay.
                </Text>
                {note}
              </>
            ) : (
              <>
                {title && <Text style={{ margin: '0 0 4px', fontSize: '17px', fontWeight: 'bold' }}>{title}</Text>}
                {event === 'opened' && <Text style={{ margin: '0 0 16px', fontSize: '14px', color: INK_2, fontStyle: 'italic' }}>{brand.emailOpener}</Text>}

                <Section>
                  {items.map((item, i) => (
                    <Row key={i} style={{ borderBottom: i < items.length - 1 ? '1px solid #f3f0ec' : undefined }}>
                      <Column><Text style={{ margin: '10px 12px 10px 0', fontSize: '15px' }}>{item.description}</Text></Column>
                      <Column align="right"><Text style={{ margin: '10px 0', fontSize: '15px', whiteSpace: 'nowrap' }}>{formatMoney(item.amountCents)}</Text></Column>
                    </Row>
                  ))}
                </Section>

                <Hr style={{ borderColor: BORDER, margin: '16px 0' }} />

                {partial ? (
                  <>
                    {amountRow('Total', formatMoney(total), { label: { color: INK_2, fontSize: '14px' }, value: { color: INK_2, fontSize: '14px' } })}
                    {amountRow('Already paid', `−${formatMoney(total - balance)}`, { label: { color: INK_2, fontSize: '14px' }, value: { color: PAID, fontSize: '14px' } })}
                  </>
                ) : amountRow('Total', formatMoney(total), { label: { color: INK_2 } })}
                {amountRow('Balance due', formatMoney(Math.max(0, balance)), {
                  label: { fontWeight: 'bold', fontSize: '16px' },
                  value: { fontWeight: 'bold', fontSize: '22px', color: balance > 0 ? DUE : PAID },
                })}

                {note}

                {attachmentCount > 0 && (
                  <Text style={{ margin: '24px 0 0', fontSize: '14px', color: INK_2, textAlign: 'center' }}>
                    {plural(attachmentCount, 'receipt')} {attachmentCount === 1 ? 'is' : 'are'} on your invoice page.
                  </Text>
                )}

                <Section style={{ marginTop: '28px', textAlign: 'center' }}>
                  <Button
                    href={payUrl}
                    style={{ backgroundColor: brand.accent.base, color: '#ffffff', padding: '14px 28px', borderRadius: '8px', fontSize: '16px', textDecoration: 'none' }}
                  >
                    View &amp; settle up
                  </Button>
                </Section>

                {event === 'opened' && footnote('Still adding expenses. Pay now or wait for the final total.')}
                {event === 'finalized' && footnote(brand.emailIntro.finalized(''))}
                {event === 'merged' && replacedLink && footnote('Your previous invoice link no longer works. Use the button above.')}
              </>
            )}
          </Section>

          <Text style={{ margin: '20px 0 0', fontSize: '12px', color: INK_3, textAlign: 'center' }}>{brand.emailFooter}</Text>
        </Container>
      </Body>
    </Html>
  )
}
