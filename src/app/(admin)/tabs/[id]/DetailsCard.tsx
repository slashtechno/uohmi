'use client'
import { useState } from 'react'
import { ModePicker } from '@/components/ModePicker'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { TabFields, type TabFieldValues } from '@/components/tabs/TabFields'
import { useAction } from '@/hooks/useAction'
import { isMemo, TONES, type Tone } from '@/lib/branding'
import type { Tab } from '@/lib/db'
import { updateDetails } from '../actions'

export function DetailsCard({ tab }: { tab: Tab }) {
  const memo = isMemo(tab.mode)
  const [form, setForm] = useState<TabFieldValues>({
    title: tab.title ?? '',
    recipientName: tab.recipientName ?? '',
    recipientEmail: tab.recipientEmail ?? '',
    notes: tab.notes ?? '',
  })
  const [tone, setTone] = useState<Tone | undefined>(memo ? undefined : (tab.mode as Tone))
  const [save, pending] = useAction(updateDetails)

  return (
    <details className="group rounded-xl border border-border bg-card">
      <summary className="cursor-pointer list-none p-4 text-sm font-medium text-ink-2 select-none hover:text-ink md:px-6">Edit details</summary>
      <Card className="border-0 pt-0">
        <form className="space-y-4" onSubmit={async e => { e.preventDefault(); await save(tab.id, { ...form, tone }) }}>
          {tone && <ModePicker modes={TONES} value={tone} onChange={setTone} />}
          <TabFields memo={memo} values={form} onChange={patch => setForm(f => ({ ...f, ...patch }))} />
          <Button type="submit" pending={pending}>Save</Button>
        </form>
      </Card>
    </details>
  )
}
