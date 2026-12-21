/** Whether read receipts are also kept on the tab. Off: just their items, e.g. for a screenshot with other transactions on it. */
export function AttachToggle({ checked, onChange, payerSees }: { checked: boolean; onChange: (checked: boolean) => void; payerSees: boolean }) {
  return (
    <label className="flex items-center gap-2 text-xs text-ink-2">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="accent-[var(--accent)]" />
      <span>Attach the receipt files{payerSees ? ' (the payer can view them)' : ''}</span>
    </label>
  )
}
