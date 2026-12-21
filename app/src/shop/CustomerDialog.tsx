import { useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Customer } from '../lib/types'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Field, Input } from '../ui/Field'

const FIELDS = ['name', 'company', 'contact', 'phone', 'email', 'address', 'city', 'state', 'zip', 'ship_address', 'ship_city', 'ship_state', 'ship_zip'] as const
type Key = (typeof FIELDS)[number]

export function CustomerDialog({ customer, onClose, onSaved }: { customer: Customer; onClose: () => void; onSaved: (c: Customer) => void }) {
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, customer[k] ?? ''])) as Record<Key, string>)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const input = (k: Key, label: string) => (
    <Field label={label}>
      <Input value={form[k]} maxLength={k.endsWith('state') ? 2 : undefined} onChange={(e) => setForm({ ...form, [k]: k.endsWith('state') ? e.target.value.toUpperCase() : e.target.value })} />
    </Field>
  )
  const place = (prefix: '' | 'ship_') => (
    <>
      {input(`${prefix}address`, 'Street address')}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 70px 110px', gap: 8 }}>
        {input(`${prefix}city`, 'City')}
        {input(`${prefix}state`, 'State')}
        {input(`${prefix}zip`, 'ZIP')}
      </div>
    </>
  )

  async function save() {
    setError('')
    if (!form.name.trim()) return setError('The customer needs a name.')
    if ([form.state, form.ship_state].some((s) => s.trim() && !/^[A-Z]{2}$/.test(s.trim()))) return setError('Use the two-letter state, like NE.')
    setBusy(true)
    const patch = Object.fromEntries(FIELDS.map((k) => [k, form[k].trim() || null]))
    const { data, error } = await supabase.from('customers').update(patch).eq('id', customer.id).select().single()
    setBusy(false)
    if (error) return setError(error.message)
    onSaved(data as Customer)
  }

  return (
    <Dialog
      title="Customer details"
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={save}>Save</Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 8, maxHeight: '65vh', overflowY: 'auto' }}>
        {input('name', 'Customer name')}
        {input('company', 'Business name (if the customer is saved under a person)')}
        {input('contact', 'Contact person')}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {input('phone', 'Phone')}
          {input('email', 'Email')}
        </div>
        <div className="kicker" style={{ marginTop: 8 }}>Billing address</div>
        {place('')}
        <div className="kicker" style={{ marginTop: 8 }}>Ship to (leave blank if the same)</div>
        {place('ship_')}
        {error && <div style={{ color: 'var(--color-accent)' }}>{error}</div>}
      </div>
    </Dialog>
  )
}
