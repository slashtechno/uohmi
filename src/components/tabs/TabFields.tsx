import { Field, Input, Textarea } from '@/components/ui/Field'

export type TabFieldValues = { title: string; recipientName: string; recipientEmail: string; notes: string }

/**
 * The text fields every tab has, worded once for the new-tab form, "Edit details" and "Send as
 * invoice". Invoices show the title and note to the payer; memos keep them private.
 */
export function TabFields({ memo, values, onChange, autoFocus }: {
  memo: boolean
  values: TabFieldValues
  onChange: (patch: Partial<TabFieldValues>) => void
  autoFocus?: boolean
}) {
  return (
    <>
      <Field label="Title (optional)" hint={memo ? undefined : 'Shown to them. Without one, the invoice uses their name.'}>
        {id => <Input id={id} value={values.title} onChange={e => onChange({ title: e.target.value })} placeholder={memo ? 'Lake trip, office supplies…' : 'Dinner at Joe’s Pizza'} maxLength={120} autoFocus={autoFocus} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={memo ? 'Who’s it with? (optional)' : 'Who owes you?'}>
          {id => <Input id={id} value={values.recipientName} onChange={e => onChange({ recipientName: e.target.value })} placeholder="Name" autoComplete="off" required={!memo} />}
        </Field>
        {!memo && (
          <Field label="Their email">
            {id => <Input id={id} type="email" value={values.recipientEmail} onChange={e => onChange({ recipientEmail: e.target.value })} placeholder="friend@example.com" autoComplete="off" required />}
          </Field>
        )}
      </div>
      <Field label="Note (optional)" hint={memo ? 'Only you see this.' : 'Shown to them on the invoice.'}>
        {id => <Textarea id={id} value={values.notes} onChange={e => onChange({ notes: e.target.value })} placeholder={memo ? 'Anything to remember…' : 'A gentle reminder…'} maxLength={1000} />}
      </Field>
    </>
  )
}
