'use client'
import { startRegistration } from '@simplewebauthn/browser'
import { KeyRound, Smartphone, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { ConfirmAction } from '@/components/ui/Dialog'
import { Field, Input } from '@/components/ui/Field'
import { useAction } from '@/hooks/useAction'
import { formatDate } from '@/lib/format'
import { disableTotp, enableTotp, newTotpSecret, passkeyRegistrationOptions, registerPasskey, removePasskey } from './actions'

type Passkey = { id: string; name: string; createdAt: string; lastUsedAt?: string }

export function PasskeysCard({ passkeys, host }: { passkeys: Passkey[]; host: string }) {
  const [name, setName] = useState('')
  const [getOptions, loadingOptions] = useAction(passkeyRegistrationOptions)
  const [register, registering] = useAction(registerPasskey)

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    const options = await getOptions()
    if (!options.ok || !options.data) return
    try {
      const response = await startRegistration({ optionsJSON: options.data })
      if ((await register(response, name)).ok) setName('')
    } catch {
      toast.message('No passkey was added.')
    }
  }

  return (
    <Card>
      <CardHeader title="Passkeys" count={passkeys.length} />
      <p className="mb-4 text-sm text-ink-2">Sign in with Face ID, Touch ID or a security key, without the password or a code. Passkeys work at {host} only.</p>
      {passkeys.length > 0 && (
        <ul className="mb-4 divide-y divide-border">
          {passkeys.map(p => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2">
              <span className="flex items-center gap-2 text-ink">
                <KeyRound className="size-4 text-ink-3" />
                {p.name}
                <span className="text-xs text-ink-3">{p.lastUsedAt ? `Last used ${formatDate(p.lastUsedAt)}` : `Added ${formatDate(p.createdAt)}`}</span>
              </span>
              <ConfirmAction
                trigger={<Button variant="ghost" size="icon" aria-label={`Remove ${p.name}`}><Trash2 /></Button>}
                title="Remove passkey"
                description={`"${p.name}" won't be able to sign in anymore. Remove its entry from your device's password manager too.`}
                confirmLabel="Remove"
                danger
                action={() => removePasskey(p.id)}
              />
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <Input aria-label="Passkey name" value={name} onChange={e => setName(e.target.value)} placeholder="Name, like “iPhone”" required maxLength={60} className="flex-1" />
        <Button type="submit" pending={loadingOptions || registering}><KeyRound />Add passkey</Button>
      </form>
    </Card>
  )
}

export function TotpCard({ enabled }: { enabled: boolean }) {
  const [setup, setSetup] = useState<{ secret: string; qrSvg: string } | null>(null)
  const [code, setCode] = useState('')
  const [start, starting] = useAction(newTotpSecret)
  const [enable, enabling] = useAction(enableTotp)
  const [disable, disabling] = useAction(disableTotp)

  const begin = async () => {
    const result = await start()
    if (result.ok && result.data) setSetup(result.data)
  }
  const confirm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!setup) return
    if ((await enable(setup.secret, code)).ok) { setSetup(null); setCode('') }
  }
  const turnOff = async (e: React.FormEvent) => {
    e.preventDefault()
    if ((await disable(code)).ok) setCode('')
  }
  const codeField = (
    <Field label="Code from the app">
      {id => <Input id={id} value={code} onChange={e => setCode(e.target.value)} required inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={8} />}
    </Field>
  )

  return (
    <Card>
      <CardHeader title="Authenticator app" />
      {enabled ? (
        <form onSubmit={turnOff} className="space-y-4">
          <p className="flex items-center gap-2 text-sm text-ink-2"><Smartphone className="size-4" />On. Signing in with the password also asks for a code.</p>
          {codeField}
          <Button type="submit" variant="danger" pending={disabling}>Turn off</Button>
        </form>
      ) : setup ? (
        <form onSubmit={confirm} className="space-y-4">
          <p className="text-sm text-ink-2">Scan this with your authenticator app (1Password, Google Authenticator, …), then enter the code it shows.</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- an inline SVG data URI, generated on our server */}
          <img src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`} alt="QR code for your authenticator app" className="size-44 rounded-lg border border-border bg-white p-2" />
          <p className="text-xs text-ink-3">Can&apos;t scan? Enter this key: <code className="select-all break-all font-mono text-ink-2">{setup.secret}</code></p>
          {codeField}
          <div className="flex gap-2">
            <Button type="submit" variant="primary" pending={enabling}>Turn on</Button>
            <Button onClick={() => { setSetup(null); setCode('') }}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-ink-2">Ask for a 6-digit code after the password. Passkeys still sign in on their own.</p>
          <Button pending={starting} onClick={begin}><Smartphone />Set up</Button>
        </div>
      )}
    </Card>
  )
}
