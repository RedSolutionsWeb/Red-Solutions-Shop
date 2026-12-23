import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useToast } from '../ui/Toast'
import type { BundlePricing, Customer, PartView, Profile, Quote, QuoteLine, TrailerModel } from '../lib/types'
import { money } from '../lib/money'
import { searchParts } from '../lib/partSearch'
import { Button } from '../ui/Button'
import { Field, Input, Select, Textarea } from '../ui/Field'
import { statusTag } from './Quotes'
import { Dialog } from '../ui/Dialog'

interface IncomeAccount { id: number; code: string; name: string }

/** Shrink a photo to ~900px JPEG so it can live with the quote data. */
export async function resizePhoto(file: File, max = 900): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = bad
      i.src = url
    })
    const k = Math.min(1, max / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function QuoteDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { identity } = useAuth()
  const isManager = identity?.kind === 'staff' && ['owner', 'sales'].includes(identity.profile.role)

  const [q, setQ] = useState<Quote | null>(null)
  const [lines, setLines] = useState<QuoteLine[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [parts, setParts] = useState<PartView[]>([])
  const [bundles, setBundles] = useState<BundlePricing[]>([])
  const [trailers, setTrailers] = useState<TrailerModel[]>([])
  const [typedPriceSkus, setTypedPriceSkus] = useState<string[]>([])
  const [photos, setPhotos] = useState<Record<string, string>>({})
  const [accounts, setAccounts] = useState<IncomeAccount[]>([])
  const [people, setPeople] = useState<Profile[]>([])
  const [taxRate, setTaxRate] = useState(0.055)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [templateName, setTemplateName] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // add-line forms
  const [section, setSection] = useState('')
  const [skuText, setSkuText] = useState('')
  const [qtyText, setQtyText] = useState('1')
  const [kitPick, setKitPick] = useState('')
  const [kitQty, setKitQty] = useState('1')
  const [laborDesc, setLaborDesc] = useState('')
  const [laborHrs, setLaborHrs] = useState('')
  const [otherDesc, setOtherDesc] = useState('')
  const [otherPrice, setOtherPrice] = useState('')
  const [otherAcct, setOtherAcct] = useState('')

  async function load() {
    const [qr, lr, cr, pr, ph, ac, pe, ss, bu, tp, tm] = await Promise.all([
      supabase.from('quotes').select('*').eq('id', id).maybeSingle(),
      supabase.from('quote_lines').select('*').eq('quote_id', id).order('sort').order('id'),
      supabase.from('customers').select('*').order('name'),
      supabase.from('parts_view').select('*'),
      supabase.from('part_photos').select('sku'),
      supabase.from('income_accounts').select('*').order('code'),
      supabase.from('profiles').select('*').order('name'),
      supabase.from('shop_settings').select('tax_rate').maybeSingle(),
      supabase.from('bundle_pricing').select('*').order('name'),
      supabase.from('parts').select('sku').eq('price_per_sale', true),
      supabase.from('trailer_models_view').select('*'),
    ])
    setQ(qr.data as Quote)
    setLines((lr.data as QuoteLine[]) ?? [])
    setCustomers((cr.data as Customer[]) ?? [])
    setParts((pr.data as PartView[]) ?? [])
    setPhotos(Object.fromEntries(((ph.data as { sku: string }[]) ?? []).map((p) => [p.sku, '1'])))
    setAccounts((ac.data as IncomeAccount[]) ?? [])
    setPeople(((pe.data as Profile[]) ?? []).filter((p) => p.role === 'owner' || p.role === 'sales'))
    setBundles((bu.data as BundlePricing[]) ?? [])
    setTrailers((tm.data as TrailerModel[]) ?? [])
    setTypedPriceSkus(((tp.data as { sku: string }[]) ?? []).map((p) => p.sku))
    if (ss.data) setTaxRate(Number((ss.data as { tax_rate: number }).tax_rate))
  }
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const customer = customers.find((c) => c.id === q?.customer_id) ?? null
  const locked = !!q && (q.status === 'approved' || q.status === 'declined')
  const exempt = !!q && (q.tax_exempt || !!(customer as (Customer & { tax_exempt?: boolean }) | null)?.tax_exempt)
  const subtotal = lines.reduce((s, l) => s + Math.round(l.qty * l.unit_price * 100) / 100, 0)
  const tax = exempt ? 0 : Math.round(subtotal * taxRate * 100) / 100
  const cost = lines.reduce((s, l) => s + (l.kind === 'part' ? l.qty * Number(parts.find((p) => p.sku === l.sku)?.cost ?? 0) : 0), 0)
  const needsPrice = (l: QuoteLine) => l.unit_price - l.electrical <= 0 && !!l.sku && typedPriceSkus.includes(l.sku)
  const sections = useMemo(() => [...new Set(lines.map((l) => l.section ?? ''))], [lines])
  const suggestions = useMemo(() => searchParts(parts, skuText), [parts, skuText])

  async function patchQuote(patch: Partial<Quote>) {
    if (!q) return
    setQ({ ...q, ...patch })
    const { error } = await supabase.from('quotes').update(patch).eq('id', q.id)
    if (error) toast(error.message)
  }
  async function patchLine(l: QuoteLine, patch: Partial<QuoteLine>) {
    setLines(lines.map((x) => (x.id === l.id ? { ...x, ...patch } : x)))
    const { error } = await supabase.from('quote_lines').update(patch).eq('id', l.id)
    if (error) toast(error.message)
  }
  async function addLine(row: Partial<QuoteLine>) {
    if (!q) return
    const sort = (lines.reduce((m, l) => Math.max(m, l.sort), 0) || 0) + 1
    const { error } = await supabase.from('quote_lines').insert({ quote_id: q.id, sort, section: section.trim() || null, ...row })
    if (error) setError(error.message)
    else load()
  }
  async function move(l: QuoteLine, dir: -1 | 1) {
    const i = lines.findIndex((x) => x.id === l.id)
    const other = lines[i + dir]
    if (!other) return
    await supabase.from('quote_lines').update({ sort: other.sort, section: other.section }).eq('id', l.id)
    await supabase.from('quote_lines').update({ sort: l.sort }).eq('id', other.id)
    load()
  }

  // One price for the customer: electrical goes into the trailer's price, and the description says so.
  function setElectrical(l: QuoteLine, amount: number) {
    const details = amount > 0
      ? l.details?.replace(/Electrical not included\.?/i, 'Electrical included.') ?? null
      : l.details?.replace(/Electrical included\.?/i, 'Electrical not included.') ?? null
    patchLine(l, { electrical: amount, unit_price: Math.round((l.unit_price - l.electrical + amount) * 100) / 100, details })
  }

  async function addPart() {
    setError('')
    const raw = skuText.split('—')[0].trim().toLowerCase()
    const part = parts.find((p) => p.sku.toLowerCase() === raw)
    if (!part) return setError('Pick a part from the list.')
    const { data: price } = await supabase.rpc('quote_part_price', { p_customer_id: q?.customer_id ?? null, p_sku: part.sku })
    await addLine({ kind: 'part', sku: part.sku, description: part.name, details: trailers.find((t) => t.sku === part.sku)?.description || null, qty: Math.max(1, Number(qtyText) || 1), unit_price: Number(price ?? part.price) })
    setSkuText('')
    setQtyText('1')
  }
  // Kits go on as their individual parts, so stock, voids and the books treat them like any other part.
  // Catalog price, not quote_part_price: a cost-markup customer would be charged for the $0 "included" items.
  async function addKit() {
    setError('')
    const kit = bundles.find((b) => b.bundle_id === Number(kitPick))
    if (!q || !kit) return setError('Pick a kit from the list.')
    const count = Math.max(1, Math.floor(Number(kitQty)) || 1)
    const start = lines.reduce((m, l) => Math.max(m, l.sort), 0) + 1
    const rows = [...kit.components]
      .sort((a, b) => b.price - a.price || a.name.localeCompare(b.name))
      .map((c, i) => ({
        quote_id: q.id, sort: start + i, section: section.trim() || kit.name, kind: 'part',
        sku: c.sku, description: c.name, qty: c.qty * count, unit_price: c.price,
      }))
    const { error } = await supabase.from('quote_lines').insert(rows)
    if (error) return setError(error.message)
    setKitPick('')
    setKitQty('1')
    load()
  }
  async function addLabor() {
    const { data: rate } = await supabase.rpc('quote_labor_rate', { p_customer_id: q?.customer_id ?? null })
    await addLine({ kind: 'labor', description: laborDesc.trim() || 'Labor', qty: Number(laborHrs) || 1, unit_price: Number(rate ?? 120) })
    setLaborDesc('')
    setLaborHrs('')
  }
  async function addOther() {
    if (!otherDesc.trim()) return setError('Describe the item.')
    await addLine({ kind: 'other', description: otherDesc.trim(), qty: 1, unit_price: Number(otherPrice) || 0, income_account_id: otherAcct ? Number(otherAcct) : null })
    setOtherDesc('')
    setOtherPrice('')
  }

  async function uploadPhoto(l: QuoteLine, file: File) {
    const data = await resizePhoto(file)
    if (l.kind === 'part' && l.sku) {
      const { error } = await supabase.from('part_photos').upsert({ sku: l.sku, image: data, updated_at: new Date().toISOString() })
      if (error) return toast(error.message)
      toast(`Photo saved for ${l.sku} — it shows on every quote with this part`)
      load()
    } else patchLine(l, { image: data })
  }

  async function approve() {
    if (!q) return
    setError('')
    setBusy(true)
    try {
      if (q.kind === 'sale') {
        const { data, error } = await supabase.rpc('convert_quote_to_invoice', { p_quote_id: q.id })
        if (error) throw new Error(error.message)
        toast(`Quote approved — invoice ${data} created`)
        navigate(`/invoices/${data}`)
      } else {
        const { error } = await supabase.rpc('approve_repair_quote', { p_quote_id: q.id })
        if (error) throw new Error(error.message)
        toast('Quote approved — parts and labor are on the ticket')
        navigate(`/tickets/${q.ticket_id}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function saveTemplate(name: string) {
    if (!q || !name.trim()) return
    const { data, error } = await supabase.rpc('save_quote_as_template', { p_quote_id: q.id, p_title: name.trim() })
    setTemplateName(null)
    if (error) toast(error.message)
    else toast(`Saved as template ${data} — use it from New quote`)
  }

  async function remove() {
    if (!q) return
    await supabase.from('quotes').delete().eq('id', q.id)
    navigate('/quotes')
  }

  if (!q) return <p className="muted">Loading…</p>

  return (
    <div>
      <button className="btn btn-ghost" style={{ paddingLeft: 0 }} onClick={() => navigate('/quotes')}>← Quotes and Invoicing</button>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginTop: 8 }}>
        <div>
          <div className="kicker">{q.is_template ? 'Template' : q.kind === 'repair' ? `Repair quote · ticket ${q.ticket_id}` : 'Sale quote'} · {q.id}</div>
          <h2 style={{ margin: '4px 0' }}>{q.is_template ? q.title || 'Untitled template' : customer?.name ?? 'No customer'}</h2>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{statusTag(q)}</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 32, fontWeight: 800 }}>{money(subtotal + tax)}</div>
          <div className="muted">{money(subtotal)} + {exempt ? 'no tax (exempt)' : `${money(tax)} tax`}</div>
          {isManager && cost > 0 && (
            <div className="muted" style={{ fontSize: 13 }}>
              Parts cost {money(cost)} · gross profit {money(subtotal - cost)} ({subtotal ? Math.round(((subtotal - cost) / subtotal) * 100) : 0}%)
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0' }}>
        <Button onClick={() => navigate(`/quotes/${q.id}/sheet`)}>View / print quote sheet</Button>
        {!q.is_template && !locked && q.status === 'draft' && <Button onClick={() => patchQuote({ status: 'sent' })}>Mark as sent</Button>}
        {!q.is_template && !locked && (
          <Button variant="primary" disabled={busy || !lines.length} onClick={approve}>
            {q.kind === 'sale' ? 'Customer approved → create invoice' : 'Customer approved → add to ticket'}
          </Button>
        )}
        {!q.is_template && !locked && <Button onClick={() => patchQuote({ status: 'declined' })}>Declined</Button>}
        {q.invoice_id && <Button onClick={() => navigate(`/invoices/${q.invoice_id}`)}>Open invoice {q.invoice_id}</Button>}
        {isManager && !q.is_template && q.kind === 'sale' && <Button onClick={() => setTemplateName(q.title || 'Full setup')}>Save as template</Button>}
        {!locked && <Button variant="ghost" onClick={() => setConfirmDelete(true)}>Delete</Button>}
      </div>
      {error && <p style={{ color: 'var(--color-accent)' }}>{error}</p>}
      {lines.filter(needsPrice).map((l) => <p key={l.id} style={{ color: 'var(--color-accent)', fontWeight: 700 }}>Type in a price for {l.description}.</p>)}
      {templateName !== null && (
        <Dialog title="Save as template" onClose={() => setTemplateName(null)}
          actions={<><Button onClick={() => setTemplateName(null)}>Cancel</Button><Button variant="primary" onClick={() => saveTemplate(templateName)}>Save template</Button></>}>
          <p className="muted" style={{ marginTop: 0 }}>New quotes started from it get the same lines, re-priced for each customer.</p>
          <Field label="Template name"><Input autoFocus value={templateName} onChange={(e) => setTemplateName(e.target.value)} /></Field>
        </Dialog>
      )}
      {confirmDelete && (
        <Dialog title={`Delete ${q.is_template ? 'template' : 'quote'} ${q.id}?`} onClose={() => setConfirmDelete(false)}
          actions={<><Button onClick={() => setConfirmDelete(false)}>Keep it</Button><Button variant="primary" onClick={remove}>Delete</Button></>}>
          <p style={{ margin: 0 }}>This can't be undone.</p>
        </Dialog>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
        {!q.is_template && (
          <Field label="Customer">
            <Select disabled={locked || q.kind === 'repair'} value={q.customer_id ?? ''} onChange={(e) => patchQuote({ customer_id: e.target.value ? Number(e.target.value) : null })}>
              <option value="">—</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Title on the quote">
          <Input disabled={locked} value={q.title} placeholder="e.g. Black Betty Full Setup" onChange={(e) => setQ({ ...q, title: e.target.value })} onBlur={() => patchQuote({ title: q.title })} />
        </Field>
        {!q.is_template && (
          <Field label="Good until">
            <Input disabled={locked} type="date" value={q.valid_until ?? ''} onChange={(e) => patchQuote({ valid_until: e.target.value || null })} />
          </Field>
        )}
        {!q.is_template && (
          <Field label="Salesman">
            <Select disabled={locked} value={q.prepared_by ?? ''} onChange={(e) => patchQuote({ prepared_by: e.target.value || null })}>
              <option value="">—</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Financing example">
          <Select disabled={locked} value={q.show_financing ? 'yes' : 'no'} onChange={(e) => patchQuote({ show_financing: e.target.value === 'yes' })}>
            <option value="no">Don't show</option>
            <option value="yes">Show on the quote</option>
          </Select>
        </Field>
        {q.show_financing && (
          <Field label="% down">
            <Input disabled={locked} type="number" value={q.down_pct ?? 20} onChange={(e) => setQ({ ...q, down_pct: Number(e.target.value) })} onBlur={() => patchQuote({ down_pct: q.down_pct })} />
          </Field>
        )}
        {!q.is_template && (
          <Field label="Sales tax">
            <Select disabled={locked} value={q.tax_exempt ? 'exempt' : 'tax'} onChange={(e) => patchQuote({ tax_exempt: e.target.value === 'exempt' })}>
              <option value="tax">Charge tax</option>
              <option value="exempt">Tax exempt</option>
            </Select>
          </Field>
        )}
      </div>
      <Field label="Note to the customer (shows on the quote)">
        <Textarea disabled={locked} rows={2} value={q.notes ?? ''} onChange={(e) => setQ({ ...q, notes: e.target.value })} onBlur={() => patchQuote({ notes: q.notes })} />
      </Field>

      <h3 style={{ marginTop: 24 }}>Lines</h3>
      {lines.length === 0 && <p className="muted">No lines yet — add parts, labor{q.kind === 'sale' ? ' or typed-in items' : ''} below.</p>}
      {sections.map((sec) => (
        <div key={sec || '_'} style={{ marginBottom: 16 }}>
          {sec && <div className="kicker" style={{ marginTop: 8 }}>{sec}</div>}
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 70 }}>Photo</th>
                <th>Item</th>
                <th style={{ width: 80 }}>Qty</th>
                <th style={{ width: 120 }}>Price</th>
                <th style={{ width: 110, textAlign: 'right' }}>Amount</th>
                {isManager && <th style={{ width: 90, textAlign: 'right' }}>Margin</th>}
                <th style={{ width: 90 }} />
              </tr>
            </thead>
            <tbody>
              {lines.filter((l) => (l.section ?? '') === sec).map((l) => {
                const part = l.sku ? parts.find((p) => p.sku === l.sku) : null
                const hasPhoto = l.kind === 'part' ? !!(l.sku && photos[l.sku]) : !!l.image
                const c = part?.cost ? Number(part.cost) : 0
                return (
                  <tr key={l.id}>
                    <td>
                      {isManager && !locked ? (
                        <label className="btn btn-ghost" style={{ padding: 0, fontSize: 12 }} title="Upload a product photo">
                          {hasPhoto ? '✓ Photo' : '+ Photo'}
                          <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && uploadPhoto(l, e.target.files[0])} />
                        </label>
                      ) : hasPhoto ? '✓' : ''}
                    </td>
                    <td>
                      <input className="input" disabled={locked} value={l.description} onChange={(e) => setLines(lines.map((x) => (x.id === l.id ? { ...x, description: e.target.value } : x)))} onBlur={(e) => patchLine(l, { description: e.target.value })} />
                      <input className="input" disabled={locked} style={{ marginTop: 4, fontSize: 13 }} placeholder="What's included (optional)" value={l.details ?? ''} onChange={(e) => setLines(lines.map((x) => (x.id === l.id ? { ...x, details: e.target.value } : x)))} onBlur={(e) => patchLine(l, { details: e.target.value || null })} />
                      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                        {l.kind === 'part' ? `Part ${l.sku}` : l.kind === 'labor' ? 'Labor (hours × rate)' : `Typed-in item${l.income_account_id ? ' · ' + (accounts.find((a) => a.id === l.income_account_id)?.name ?? '') : ''}`}
                        {!!l.sku && trailers.some((t) => t.sku === l.sku) && (
                          <label>
                            {' · Electrical in the price $'}
                            <input
                              key={l.electrical}
                              className="input"
                              disabled={locked}
                              type="number"
                              min="0"
                              step="0.01"
                              style={{ display: 'inline-block', width: 100, padding: '1px 4px', fontSize: 12 }}
                              defaultValue={l.electrical || ''}
                              placeholder="none"
                              onBlur={(e) => {
                                const amount = Math.max(0, Number(e.target.value) || 0)
                                if (amount !== l.electrical) setElectrical(l, amount)
                              }}
                            />
                          </label>
                        )}
                        {!locked && (
                          <>
                            {' · '}
                            <input className="input" style={{ display: 'inline-block', width: 150, padding: '1px 4px', fontSize: 12 }} placeholder="Section" value={l.section ?? ''} onChange={(e) => setLines(lines.map((x) => (x.id === l.id ? { ...x, section: e.target.value } : x)))} onBlur={(e) => patchLine(l, { section: e.target.value.trim() || null })} />
                          </>
                        )}
                      </div>
                    </td>
                    <td><input className="input" disabled={locked} type="number" value={l.qty} onChange={(e) => setLines(lines.map((x) => (x.id === l.id ? { ...x, qty: Number(e.target.value) } : x)))} onBlur={(e) => patchLine(l, { qty: Number(e.target.value) || 1 })} /></td>
                    <td><input className="input" disabled={locked} type="number" step="0.01" value={l.unit_price} onChange={(e) => setLines(lines.map((x) => (x.id === l.id ? { ...x, unit_price: Number(e.target.value) } : x)))} onBlur={(e) => patchLine(l, { unit_price: Number(e.target.value) || 0 })} /></td>
                    <td style={{ textAlign: 'right' }}>{money(l.qty * l.unit_price)}</td>
                    {isManager && <td style={{ textAlign: 'right' }} className="muted">{c > 0 && l.unit_price > 0 ? Math.round((1 - c / l.unit_price) * 100) + '%' : '—'}</td>}
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {!locked && (
                        <>
                          <button className="btn btn-ghost" style={{ padding: '0 4px' }} onClick={() => move(l, -1)} title="Move up">↑</button>
                          <button className="btn btn-ghost" style={{ padding: '0 4px' }} onClick={() => move(l, 1)} title="Move down">↓</button>
                          <button className="btn btn-ghost" style={{ padding: '0 4px' }} onClick={async () => { await supabase.from('quote_lines').delete().eq('id', l.id); load() }} title="Remove">✕</button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ))}

      {!locked && (
        <div className="card" style={{ marginTop: 16 }}>
          <Field label="Section for new lines (optional — groups lines on the quote sheet)">
            <Input value={section} placeholder="e.g. Drone, power & licensing · Trailer build" onChange={(e) => setSection(e.target.value)} list="quote-sections" />
            <datalist id="quote-sections">{sections.filter(Boolean).map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px auto', gap: 8, alignItems: 'end', marginTop: 8 }}>
            <Field label={`Part — priced for ${customer?.name ?? 'this customer'}`}>
              <Input list="quote-parts" value={skuText} placeholder="Search part number or name…" onChange={(e) => setSkuText(e.target.value)} />
              <datalist id="quote-parts">{suggestions.map((p) => <option key={p.sku} value={`${p.sku} — ${p.name}`} />)}</datalist>
            </Field>
            <Field label="Qty"><Input value={qtyText} onChange={(e) => setQtyText(e.target.value)} /></Field>
            <Button onClick={addPart}>Add part</Button>
          </div>
          {bundles.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px auto', gap: 8, alignItems: 'end', marginTop: 8 }}>
              <Field label="Kit — added as its individual items">
                <Select value={kitPick} onChange={(e) => setKitPick(e.target.value)}>
                  <option value="">Pick a kit…</option>
                  {bundles.map((b) => <option key={b.bundle_id} value={b.bundle_id}>{b.name} — {money(b.retail_total)}{b.components.some((c) => typedPriceSkus.includes(c.sku)) ? ' + the used drone (you type its price)' : ''}</option>)}
                </Select>
              </Field>
              <Field label="Qty"><Input value={kitQty} onChange={(e) => setKitQty(e.target.value)} /></Field>
              <Button onClick={addKit}>Add kit</Button>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px auto', gap: 8, alignItems: 'end', marginTop: 8 }}>
            <Field label="Labor"><Input value={laborDesc} placeholder="e.g. Replace front arm, test flight" onChange={(e) => setLaborDesc(e.target.value)} /></Field>
            <Field label="Hours"><Input value={laborHrs} onChange={(e) => setLaborHrs(e.target.value)} /></Field>
            <Button onClick={addLabor}>Add labor</Button>
          </div>
          {q.kind === 'sale' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px 200px auto', gap: 8, alignItems: 'end', marginTop: 8 }}>
              <Field label="Typed-in item (not in the parts list)"><Input value={otherDesc} placeholder="e.g. Licensing package, trailer build, setup & delivery" onChange={(e) => setOtherDesc(e.target.value)} /></Field>
              <Field label="Price"><Input type="number" value={otherPrice} onChange={(e) => setOtherPrice(e.target.value)} /></Field>
              <Field label="Books income account">
                <Select value={otherAcct} onChange={(e) => setOtherAcct(e.target.value)}>
                  <option value="">Shop Supplies & Service Fees</option>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
                </Select>
              </Field>
              <Button onClick={addOther}>Add item</Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
