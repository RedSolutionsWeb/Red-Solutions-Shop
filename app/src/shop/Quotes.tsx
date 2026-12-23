import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useToast } from '../ui/Toast'
import type { Customer, Quote, QuoteSettings } from '../lib/types'
import { money } from '../lib/money'
import { Button } from '../ui/Button'
import { Field, Input, Select, Textarea } from '../ui/Field'
import { Tag } from '../ui/Tag'
import { Dialog } from '../ui/Dialog'

interface Totals { id: string; subtotal: number; tax_amount: number }

export function statusTag(q: Quote) {
  const expired = q.status === 'sent' && q.valid_until && q.valid_until < new Date().toISOString().slice(0, 10)
  if (q.is_template) return <Tag variant="outline">Template</Tag>
  if (expired) return <Tag variant="outline">Expired</Tag>
  if (q.status === 'approved') return <Tag variant="accent">{q.invoice_id ? `Invoiced ${q.invoice_id}` : 'Approved'}</Tag>
  if (q.status === 'declined') return <Tag variant="outline">Declined</Tag>
  if (q.status === 'sent') return <Tag variant="neutral">Sent</Tag>
  return <Tag variant="outline">Draft</Tag>
}

export function Quotes() {
  const navigate = useNavigate()
  const toast = useToast()
  const { identity } = useAuth()
  const isManager = identity?.kind === 'staff' && ['owner', 'sales'].includes(identity.profile.role)
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [totals, setTotals] = useState<Record<string, Totals>>({})
  const [customers, setCustomers] = useState<Customer[]>([])
  const [view, setView] = useState<'open' | 'all' | 'templates'>('open')
  const [creating, setCreating] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  async function load() {
    const [q, t, c] = await Promise.all([
      supabase.from('quotes').select('*').order('created_at', { ascending: false }),
      supabase.from('quote_totals').select('*'),
      supabase.from('customers').select('*').order('name'),
    ])
    setQuotes((q.data as Quote[]) ?? [])
    setTotals(Object.fromEntries(((t.data as Totals[]) ?? []).map((x) => [x.id, x])))
    setCustomers((c.data as Customer[]) ?? [])
  }
  useEffect(() => {
    load()
  }, [])

  const custName = (id: number | null) => customers.find((c) => c.id === id)?.name ?? '—'
  const list = useMemo(
    () =>
      quotes.filter((q) =>
        view === 'templates' ? q.is_template : !q.is_template && (view === 'all' || q.status === 'draft' || q.status === 'sent'),
      ),
    [quotes, view],
  )

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0 }}>Quotes and Invoicing</h2>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            Price it before you sell it. Approving a quote turns it into the invoice (or puts a repair's parts and labor on its ticket).
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {isManager && <Button onClick={() => setSettingsOpen(true)}>Quote sheet settings</Button>}
          <Button variant="primary" onClick={() => setCreating(true)}>New quote</Button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, margin: '16px 0' }}>
        {(['open', 'all', 'templates'] as const).map((v) => (
          <Button key={v} variant={view === v ? 'primary' : 'secondary'} onClick={() => setView(v)}>
            {v === 'open' ? 'Open' : v === 'all' ? 'All quotes' : 'Templates'}
          </Button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="muted">
          {view === 'templates'
            ? 'No templates yet. Build a quote you send often (like a full setup), then "Save as template" on it.'
            : 'No quotes here yet.'}
        </p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Quote</th>
              <th>{view === 'templates' ? 'Template' : 'Customer'}</th>
              <th>Type</th>
              <th>Date</th>
              <th>Valid until</th>
              <th style={{ textAlign: 'right' }}>Total</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {list.map((q) => {
              const t = totals[q.id]
              return (
                <tr key={q.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/quotes/${q.id}`)}>
                  <td>{q.id}</td>
                  <td>
                    {q.is_template ? q.title : custName(q.customer_id)}
                    {!q.is_template && q.title && <div className="muted" style={{ fontSize: 12 }}>{q.title}</div>}
                  </td>
                  <td>{q.kind === 'repair' ? `Repair · ${q.ticket_id ?? ''}` : 'Sale'}</td>
                  <td>{q.date}</td>
                  <td>{q.is_template ? '' : q.valid_until ?? ''}</td>
                  <td style={{ textAlign: 'right' }}>{t ? money(Number(t.subtotal) + Number(t.tax_amount)) : ''}</td>
                  <td>{statusTag(q)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {creating && (
        <NewQuote
          customers={customers}
          templates={quotes.filter((q) => q.is_template)}
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            toast(`Quote ${id} started`)
            navigate(`/quotes/${id}`)
          }}
        />
      )}
      {settingsOpen && <SheetSettings onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}

function NewQuote({ customers, templates, onClose, onCreated }: { customers: Customer[]; templates: Quote[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [customerId, setCustomerId] = useState('')
  const [newName, setNewName] = useState('')
  const [template, setTemplate] = useState('')
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function create() {
    setError('')
    setBusy(true)
    try {
      let cust = customerId ? Number(customerId) : null
      if (!cust && newName.trim()) {
        const { data, error } = await supabase.from('customers').insert({ name: newName.trim() }).select().single()
        if (error) throw new Error(error.message)
        cust = (data as Customer).id
      }
      if (!cust) throw new Error('Pick a customer or type a new one.')
      if (template) {
        const { data, error } = await supabase.rpc('quote_from_template', { p_template_id: template, p_customer_id: cust })
        if (error) throw new Error(error.message)
        onCreated(data as string)
        return
      }
      const { data: s } = await supabase.from('quote_settings').select('*').maybeSingle()
      const days = (s as QuoteSettings | null)?.default_valid_days ?? 30
      const until = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
      const { data, error } = await supabase
        .from('quotes')
        .insert({ kind: 'sale', customer_id: cust, title: title.trim(), valid_until: until, down_pct: (s as QuoteSettings | null)?.down_pct ?? 20 })
        .select()
        .single()
      if (error) throw new Error(error.message)
      onCreated((data as Quote).id)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      title="New quote"
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={create}>Start quote</Button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>For a repair, open the ticket and use "Quote this repair" so the quote is tied to it.</p>
      <Field label="Customer">
        <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
          <option value="">New customer…</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
      </Field>
      {!customerId && (
        <Field label="New customer name">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} />
        </Field>
      )}
      <Field label="Start from">
        <Select value={template} onChange={(e) => setTemplate(e.target.value)}>
          <option value="">A blank quote</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>Template: {t.title}</option>
          ))}
        </Select>
      </Field>
      {!template && (
        <Field label="Title on the quote (optional)">
          <Input value={title} placeholder="e.g. HD580 V3 Full Setup" onChange={(e) => setTitle(e.target.value)} />
        </Field>
      )}
      {error && <p style={{ color: 'var(--color-accent)', margin: 0 }}>{error}</p>}
    </Dialog>
  )
}

function SheetSettings({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [s, setS] = useState<QuoteSettings | null>(null)
  useEffect(() => {
    supabase.from('quote_settings').select('*').maybeSingle().then(({ data }) => setS(data as QuoteSettings))
  }, [])
  async function save() {
    if (!s) return
    const { error } = await supabase.from('quote_settings').update(s).eq('id', true)
    if (error) toast(error.message)
    else {
      toast('Quote sheet settings saved')
      onClose()
    }
  }
  return (
    <Dialog
      title="Quote sheet settings"
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>Save</Button>
        </>
      }
    >
      {!s ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Quotes good for (days)">
              <Input type="number" value={s.default_valid_days} onChange={(e) => setS({ ...s, default_valid_days: Number(e.target.value) })} />
            </Field>
            <Field label="Financing example: % down">
              <Input type="number" value={s.down_pct} onChange={(e) => setS({ ...s, down_pct: Number(e.target.value) })} />
            </Field>
          </div>
          <Field label="What's included with every setup (one per line, 'Heading: text')">
            <Textarea rows={5} value={s.included_text} onChange={(e) => setS({ ...s, included_text: e.target.value })} />
          </Field>
          <Field label="Terms (shown as an example)">
            <Textarea rows={4} value={s.terms_text} onChange={(e) => setS({ ...s, terms_text: e.target.value })} />
          </Field>
          <Field label="Contact line at the bottom of each page">
            <Input value={s.contact_line} onChange={(e) => setS({ ...s, contact_line: e.target.value })} />
          </Field>
        </>
      )}
    </Dialog>
  )
}
