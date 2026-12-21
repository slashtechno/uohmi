'use client'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input, MoneyInput } from '@/components/ui/Field'
import { centsToInput, formatMoney, parseMoney } from '@/lib/format'

// Editable item rows, used when creating a tab and when reviewing items read from receipts.

/** `date` is the receipt's purchase date for imported rows; it isn't edited here. */
export type ItemRow = { id: string; description: string; amount: string; date?: string }

export const blankRow = (): ItemRow => ({ id: crypto.randomUUID(), description: '', amount: '' })

export const rowsFrom = (items: { description: string; amountCents: number }[], date?: string): ItemRow[] =>
  items.map(i => ({ id: crypto.randomUUID(), description: i.description, amount: centsToInput(i.amountCents), date }))

const isBlank = (r: ItemRow) => !r.description.trim() && !r.amount.trim()

/** Appends rows, dropping untouched blank ones so imported items don't sit after empty rows. */
export const appendRows = (rows: ItemRow[], added: ItemRow[]) => [...rows.filter(r => !isBlank(r)), ...added]

/** Rows as items, or an error naming the first incomplete row. Blank rows are ignored. */
export function rowsToItems(rows: ItemRow[]): { items: { description: string; amountCents: number; date?: string }[] } | { error: string } {
  const items = []
  for (const [i, row] of rows.entries()) {
    if (isBlank(row)) continue
    const amountCents = parseMoney(row.amount)
    if (!row.description.trim()) return { error: `Item ${i + 1} needs a description.` }
    if (!amountCents) return { error: `Item ${i + 1} needs an amount.` }
    items.push({ description: row.description.trim(), amountCents, date: row.date })
  }
  return { items }
}

function rowsTotal(rows: ItemRow[]) {
  return rows.reduce((sum, r) => sum + (parseMoney(r.amount) ?? 0), 0)
}

export function ItemsEditor({ rows, onChange, addLabel = 'Add item' }: {
  rows: ItemRow[]
  onChange: (rows: ItemRow[]) => void
  addLabel?: string
}) {
  const update = (id: string, patch: Partial<ItemRow>) => onChange(rows.map(r => (r.id === id ? { ...r, ...patch } : r)))
  const total = rowsTotal(rows)

  return (
    <div className="space-y-2">
      {rows.map((row, i) => (
        <div key={row.id} className="flex items-center gap-2">
          <Input
            aria-label={`Item ${i + 1} description`}
            value={row.description}
            onChange={e => update(row.id, { description: e.target.value })}
            placeholder="What was this for?"
            className="flex-1"
          />
          <div className="w-32 shrink-0">
            <MoneyInput aria-label={`Item ${i + 1} amount`} value={row.amount} onValueChange={amount => update(row.id, { amount })} allowNegative />
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Remove item ${i + 1}`}
            disabled={rows.length === 1 && isBlank(row)}
            onClick={() => onChange(rows.length === 1 ? [blankRow()] : rows.filter(r => r.id !== row.id))}
          >
            <X />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between pt-1">
        <Button variant="link" size="sm" className="px-0" onClick={() => onChange([...rows, blankRow()])}>
          <Plus />{addLabel}
        </Button>
        {total > 0 && <span className="text-sm text-ink-2">Total <span className="ml-1 text-lg font-bold text-accent tabular">{formatMoney(total)}</span></span>}
      </div>
    </div>
  )
}
