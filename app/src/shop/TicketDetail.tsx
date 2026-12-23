import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useShopSettings } from '../lib/useShopSettings'
import { useReload } from './ReloadContext'
import { useToast } from '../ui/Toast'
import { money } from '../lib/money'
import { STAGES } from '../lib/types'
import { TicketQuotes } from './TicketQuotes'
import type { Customer, LaborLine, PartLine, PartView, Profile, Ticket, TimeEntry, Warranty, BundlePricing } from '../lib/types'
import { Button } from '../ui/Button'
import { Field, Input, Select, Textarea } from '../ui/Field'
import { Dialog } from '../ui/Dialog'
import { DRONE_MAKES, DRONE_MODELS } from '../lib/droneOptions'
import { SERVICE_PRESETS } from '../lib/servicePresets'
import { searchParts } from '../lib/partSearch'

function formatElapsed(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const AIRCRAFT = [
  { key: '', label: 'All aircraft' },
  { key: 'HD580', label: 'Vector HD580' },
  { key: 'C31', label: 'Ceres Air C31' },
]

export function TicketDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const settings = useShopSettings()
  const { bump } = useReload()
  const toast = useToast()
  const { identity } = useAuth()
  const myId = identity?.kind === 'staff' ? identity.profile.id : null

  const [ticket, setTicket] = useState<Ticket | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [labor, setLabor] = useState<LaborLine[]>([])
  const [myTimer, setMyTimer] = useState<TimeEntry | null>(null)
  const [ticketTimers, setTicketTimers] = useState<TimeEntry[]>([])
  const [timerDesc, setTimerDesc] = useState('')
  const [now, setNow] = useState(Date.now())
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [partLines, setPartLines] = useState<PartLine[]>([])
  const [parts, setParts] = useState<PartView[]>([])
  const [bundles, setBundles] = useState<BundlePricing[]>([])
  const [techs, setTechs] = useState<Profile[]>([])
  const [invoiceId, setInvoiceId] = useState<string | null>(null)

  const [aircraft, setAircraft] = useState('')
  const [section, setSection] = useState('')
  const [skuText, setSkuText] = useState('')
  const [pullQty, setPullQty] = useState('1')
  const [bundlePick, setBundlePick] = useState('')
  const [bundleQty, setBundleQty] = useState('1')
  const [servicePick, setServicePick] = useState('')
  const [laborDesc, setLaborDesc] = useState('')
  const [laborHours, setLaborHours] = useState('')
  const [laborRate, setLaborRate] = useState(String(settings.labor_rate))
  const [rateTouched, setRateTouched] = useState(false)
  const [flash, setFlash] = useState('')

  // Keep the rate field pre-filled with the customer's own labor rate if
  // they have one (e.g. RedAir's $50/hr), else the shop's default --
  // until the user actually edits it (settings/customer load async, so
  // this also covers either arriving after the field's already rendered
  // with a fallback).
  const defaultLaborRate = customer?.labor_rate ?? settings.labor_rate
  useEffect(() => {
    if (!rateTouched) setLaborRate(String(defaultLaborRate))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultLaborRate, rateTouched])

  async function load() {
    if (!id) return
    const [tRes, laborRes, linesRes, partsRes, bundlesRes, profilesRes, invRes, ticketTimersRes, myTimerRes] = await Promise.all([
      supabase.from('tickets').select('*').eq('id', id).is('deleted_at', null).maybeSingle(),
      supabase.from('labor_lines').select('*').eq('ticket_id', id).order('id'),
      supabase.from('part_lines').select('*').eq('ticket_id', id).order('id'),
      supabase.from('parts_view').select('*'),
      supabase.from('bundle_pricing').select('*'),
      supabase.from('profiles').select('*'),
      supabase.from('invoices').select('id').eq('ticket_id', id).is('voided_at', null).maybeSingle(),
      supabase.from('time_entries').select('*').eq('ticket_id', id).is('stopped_at', null),
      myId ? supabase.from('time_entries').select('*').eq('tech_id', myId).is('stopped_at', null).maybeSingle() : null,
    ])
    if (!tRes.data) {
      navigate('/')
      return
    }
    setTicket(tRes.data as Ticket)
    setLabor((laborRes.data as LaborLine[]) ?? [])
    setPartLines((linesRes.data as PartLine[]) ?? [])
    setParts((partsRes.data as PartView[]) ?? [])
    setBundles((bundlesRes.data as BundlePricing[]) ?? [])
    setTechs((profilesRes.data as Profile[]) ?? [])
    setInvoiceId((invRes.data as { id: string } | null)?.id ?? null)
    setTicketTimers((ticketTimersRes.data as TimeEntry[]) ?? [])
    setMyTimer((myTimerRes?.data as TimeEntry | null) ?? null)
    if (tRes.data?.customer_id) {
      const { data } = await supabase.from('customers').select('*').eq('id', tRes.data.customer_id).single()
      setCustomer(data as Customer)
    }
  }

  useEffect(() => {
    if (!myTimer) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [myTimer])

  async function startTimer() {
    if (!ticket) return
    const { error } = await supabase.rpc('start_timer', { p_ticket_id: ticket.id, p_description: timerDesc || 'Labor' })
    if (error) {
      toast(error.message)
      return
    }
    setTimerDesc('')
    load()
  }

  async function stopTimer() {
    if (!myTimer) return
    const { data, error } = await supabase.rpc('stop_timer', { p_time_entry_id: myTimer.id })
    if (error) {
      toast(error.message)
      return
    }
    toast(data ? 'Time logged to labor' : 'Timer discarded — too short to log')
    load()
  }

  async function cancelTimer() {
    if (!myTimer) return
    await supabase.rpc('cancel_timer', { p_time_entry_id: myTimer.id })
    toast('Timer discarded')
    load()
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  async function saveTicket(patch: Partial<Ticket>) {
    if (!ticket) return
    setTicket({ ...ticket, ...patch })
    await supabase.from('tickets').update(patch).eq('id', ticket.id)
    bump()
  }

  function saveSerialAt(field: 'battery_serials' | 'charger_serials', size: number, i: number, value: string) {
    if (!ticket) return
    const arr = [...(ticket[field] ?? Array(size).fill(''))]
    arr[i] = value
    const trimmed = arr.map((s) => (s ?? '').trim())
    saveTicket({ [field]: trimmed.some(Boolean) ? trimmed : null })
  }

  const laborTotal = labor.reduce((s, l) => s + Number(l.hours) * Number(l.rate), 0)
  const partsTotal = partLines.reduce((s, p) => s + Number(p.qty) * Number(p.price), 0)
  const partsCount = partLines.reduce((s, p) => s + Number(p.qty), 0)
  const subtotal = laborTotal + partsTotal
  const taxable = ticket?.warranty === 'none' && !customer?.tax_exempt
  const tax = taxable ? Math.round(subtotal * settings.tax_rate * 100) / 100 : 0
  const grand = subtotal + tax

  const scopedParts = useMemo(() => {
    let list = parts
    if (aircraft) list = list.filter((p) => p.fits.includes(aircraft) || p.fits.includes('All'))
    if (section) list = list.filter((p) => p.category === section)
    return list
  }, [parts, aircraft, section])

  const sections = useMemo(() => {
    const scope = aircraft ? parts.filter((p) => p.fits.includes(aircraft) || p.fits.includes('All')) : parts
    const cats = new Map<string, number>()
    for (const p of scope) cats.set(p.category ?? '', (cats.get(p.category ?? '') ?? 0) + 1)
    return Array.from(cats.entries())
  }, [parts, aircraft])

  async function addLabor() {
    if (!ticket) return
    if (!laborDesc.trim()) {
      setFlash('Describe the work first')
      return
    }
    const hours = Number(laborHours)
    if (!hours || hours <= 0) {
      setFlash('Enter how many hours this took')
      return
    }
    const rate = Number(laborRate) || defaultLaborRate
    await supabase.from('labor_lines').insert({ ticket_id: ticket.id, description: laborDesc, hours, rate })
    setLaborDesc('')
    setLaborHours('')
    setLaborRate(String(defaultLaborRate))
    setRateTouched(false)
    load()
  }

  async function removeLabor(lineId: number) {
    await supabase.from('labor_lines').delete().eq('id', lineId)
    load()
  }

  async function addServicePreset() {
    if (!ticket || !servicePick) return
    const preset = SERVICE_PRESETS.find((p) => p.label === servicePick)
    if (!preset) return
    await supabase.from('labor_lines').insert({ ticket_id: ticket.id, description: preset.label, hours: 1, rate: preset.amount })
    setServicePick('')
    load()
  }

  function resolveSku(text: string): PartView | null {
    // Always search the full catalog here, not scopedParts -- the
    // aircraft/section selectors are just a browsing aid for the
    // suggestion list below, and shouldn't make an exact SKU or an
    // unambiguous name search silently find nothing just because a
    // filter was left on from earlier.
    const raw = text.trim()
    if (!raw) return null
    const exact = parts.find((p) => p.sku.toLowerCase() === raw.toLowerCase())
    if (exact) return exact
    const beforeDash = raw.split('—')[0].trim()
    const exact2 = parts.find((p) => p.sku.toLowerCase() === beforeDash.toLowerCase())
    if (exact2) return exact2
    const tokens = raw.toLowerCase().split(/[\s,()-]+/).filter(Boolean)
    const matches = parts.filter((p) => {
      const hay = `${p.sku} ${p.name} ${p.category ?? ''}`.toLowerCase()
      return tokens.every((t) => hay.includes(t))
    })
    if (matches.length === 1) return matches[0]
    if (matches.length === 0) setFlash('Type a SKU or part name')
    else setFlash(`${matches.length} parts match — pick one from the list`)
    return null
  }

  async function pullPart() {
    if (!ticket) return
    const part = resolveSku(skuText)
    if (!part) return
    const qty = Math.max(1, Number(pullQty) || 1)
    const { data, error } = await supabase.rpc('pull_part', { p_ticket_id: ticket.id, p_sku: part.sku, p_qty: qty })
    if (error) {
      setFlash(error.message)
      return
    }
    const newQty = (data as { new_qty: number }[])?.[0]?.new_qty ?? 0
    const onHand = newQty
    if (part.category !== 'Service' && onHand < 0) {
      setFlash(`${qty} × ${part.sku} added — short ${-onHand}, needs ordering`)
    } else {
      setFlash(`${qty} × ${part.sku} pulled — ${onHand} left on hand`)
    }
    setSkuText('')
    setPullQty('1')
    load()
  }

  async function pullBundle() {
    if (!ticket || !bundlePick) return
    const qty = Math.max(1, Number(bundleQty) || 1)
    const { error } = await supabase.rpc('pull_bundle', {
      p_ticket_id: ticket.id,
      p_bundle_id: Number(bundlePick),
      p_qty: qty,
    })
    if (error) {
      setFlash(error.message)
      return
    }
    setBundlePick('')
    setBundleQty('1')
    load()
  }

  async function returnLine(lineId: number) {
    await supabase.rpc('return_part_line', { p_line_id: lineId })
    load()
  }

  async function deleteTicket() {
    if (!ticket) return
    setDeleteError('')
    const { error } = await supabase.rpc('delete_ticket', { p_ticket_id: ticket.id })
    if (error) {
      setDeleteError(error.message)
      return
    }
    toast(`${ticket.id} deleted`)
    navigate('/')
  }

  async function createInvoice() {
    if (!ticket) return
    const { data, error } = await supabase.rpc('create_invoice_from_ticket', { p_ticket_id: ticket.id })
    if (error) {
      toast(error.message)
      return
    }
    bump()
    navigate(`/invoices/${data}`)
  }

  /** For our own drones or work we don't bill: the ticket is done, and nothing goes to QuickBooks. */
  async function closeWithoutInvoice() {
    if (!ticket) return
    const { error } = await supabase.from('tickets').update({ status: 'invoiced' }).eq('id', ticket.id)
    if (error) {
      toast(error.message)
      return
    }
    setCloseOpen(false)
    toast(`${ticket.id} closed without an invoice`)
    bump()
    load()
  }

  if (!ticket) return null

  const contactLine = [customer?.contact, customer?.phone, customer?.email].filter(Boolean).join('  ·  ')

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.4fr minmax(320px, 1fr)', gap: 32 }}>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <Button variant="ghost" onClick={() => navigate('/')}>
            ← Job board
          </Button>
          <div style={{ display: 'flex', gap: 8 }}>
            {ticket.status === 'intake' && (
              <Button variant="ghost" onClick={() => setDeleteOpen(true)}>
                Delete ticket
              </Button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 8 }}>
          <div>
            <div className="kicker">
              {ticket.id} · opened {new Date(ticket.opened_at).toLocaleDateString()}
            </div>
            <h2 style={{ margin: 0 }}>{customer?.name ?? 'Unknown customer'}</h2>
            <div className="muted" style={{ fontSize: 13 }}>
              {contactLine}
            </div>
            {(customer?.parts_markup_pct != null || customer?.labor_rate != null) && (
              <div style={{ fontSize: 12, color: 'var(--color-accent)', marginTop: 2 }}>
                Special pricing:
                {customer?.parts_markup_pct != null ? ` parts at cost +${customer.parts_markup_pct}%` : ''}
                {customer?.parts_markup_pct != null && customer?.labor_rate != null ? ',' : ''}
                {customer?.labor_rate != null ? ` labor $${customer.labor_rate}/hr` : ''}
              </div>
            )}
          </div>
          <div style={{ fontSize: 28, fontFamily: 'var(--font-heading)', fontWeight: 800 }}>{money(grand)}</div>
        </div>

        <hr className="hr" />

        <TicketQuotes ticketId={ticket.id} customerId={ticket.customer_id} status={ticket.status} />

        <div style={{ marginBottom: 16 }}>
          <div className="kicker" style={{ marginBottom: 6 }}>
            Stage
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {STAGES.map((s) => {
              const active = ticket.status === s.key
              return (
                <button
                  key={s.key}
                  className="btn"
                  style={{
                    background: active ? 'var(--color-accent)' : 'transparent',
                    color: active ? 'var(--color-bg)' : undefined,
                    border: active ? 'none' : '1px solid var(--color-divider)',
                  }}
                  onClick={() => saveTicket({ status: s.key })}
                >
                  {s.label}
                </button>
              )
            })}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12, marginBottom: 12 }}>
          <Field label="Make">
            <Select value={ticket.make ?? ''} onChange={(e) => saveTicket({ make: e.target.value })}>
              <option value="">—</option>
              {DRONE_MAKES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Model">
            <Input
              list="model-options"
              defaultValue={ticket.model ?? ''}
              key={ticket.model ?? ''}
              onBlur={(e) => saveTicket({ model: e.target.value })}
              placeholder="Type or pick a model"
            />
            <datalist id="model-options">
              {DRONE_MODELS.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>
          <Field label="Nickname">
            <Input defaultValue={ticket.nickname ?? ''} onBlur={(e) => saveTicket({ nickname: e.target.value })} />
          </Field>
          <Field label="Serial no.">
            <Input defaultValue={ticket.serial ?? ''} onBlur={(e) => saveTicket({ serial: e.target.value })} />
          </Field>
          {ticket.serial && (
            <div style={{ gridColumn: '1 / -1', marginTop: -8 }}>
              <Button variant="ghost" onClick={() => navigate(`/drones?serial=${encodeURIComponent(ticket.serial!)}`)}>
                View full service history for this S/N
              </Button>
            </div>
          )}
          <div style={{ gridColumn: '1 / -1' }}>
            <Field label="Battery serial numbers">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
                {Array.from({ length: 6 }, (_, i) => (
                  <Input
                    key={i}
                    defaultValue={ticket.battery_serials?.[i] ?? ''}
                    placeholder={`Battery ${i + 1}`}
                    onBlur={(e) => saveSerialAt('battery_serials', 6, i, e.target.value)}
                  />
                ))}
              </div>
            </Field>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <Field label="Charger serial numbers">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {Array.from({ length: 3 }, (_, i) => (
                  <Input
                    key={i}
                    defaultValue={ticket.charger_serials?.[i] ?? ''}
                    placeholder={`Charger ${i + 1}`}
                    onBlur={(e) => saveSerialAt('charger_serials', 3, i, e.target.value)}
                  />
                ))}
              </div>
            </Field>
          </div>
          <Field label="Tech assigned">
            <Select value={ticket.tech_id ?? ''} onChange={(e) => saveTicket({ tech_id: e.target.value || null })}>
              <option value="">—</option>
              {techs.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Warranty / insurance">
            <Select value={ticket.warranty} onChange={(e) => saveTicket({ warranty: e.target.value as Warranty })}>
              <option value="none">Billable — customer pays</option>
              <option value="warranty">Warranty claim</option>
              <option value="insurance">Insurance claim</option>
            </Select>
          </Field>
          <Field label="Claim / PO number">
            <Input defaultValue={ticket.claim ?? ''} onBlur={(e) => saveTicket({ claim: e.target.value })} />
          </Field>
        </div>

        <Field label="Reported issue">
          <Textarea defaultValue={ticket.issue ?? ''} onBlur={(e) => saveTicket({ issue: e.target.value })} />
        </Field>
        <Field label="Tech notes">
          <Textarea
            style={{ minHeight: 70 }}
            defaultValue={ticket.notes ?? ''}
            onBlur={(e) => saveTicket({ notes: e.target.value })}
          />
        </Field>
      </div>

      <div>
        <h5>Labor</h5>

        <div style={{ marginBottom: 12 }}>
          {myTimer && myTimer.ticket_id === ticket.id ? (
            <div className="card" style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ fontFamily: 'var(--font-heading)', fontSize: 20, fontWeight: 800 }}>
                {formatElapsed(now - new Date(myTimer.started_at).getTime())}
              </div>
              <span className="muted" style={{ fontSize: 12 }}>
                running on this job — {myTimer.description}
              </span>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                <Button variant="ghost" onClick={cancelTimer}>
                  Discard
                </Button>
                <Button variant="primary" onClick={stopTimer}>
                  Stop &amp; log time
                </Button>
              </div>
            </div>
          ) : myTimer ? (
            <div className="muted" style={{ fontSize: 12 }}>
              You have a timer running on ticket {myTimer.ticket_id} — stop it before starting one here.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '2fr auto', gap: 8 }}>
              <Input
                placeholder="What are you working on? (optional)"
                value={timerDesc}
                onChange={(e) => setTimerDesc(e.target.value)}
              />
              <Button variant="secondary" onClick={startTimer}>
                Start timer
              </Button>
            </div>
          )}
          {ticketTimers.filter((t) => t.tech_id !== myId).length > 0 && (
            <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              Also on the clock:{' '}
              {ticketTimers
                .filter((t) => t.tech_id !== myId)
                .map((t) => techs.find((p) => p.id === t.tech_id)?.name ?? 'someone')
                .join(', ')}
            </div>
          )}
        </div>

        <table className="table">
          <thead>
            <tr>
              <th>Work performed</th>
              <th>Hrs</th>
              <th>Rate</th>
              <th>Amount</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {labor.map((l) => (
              <tr key={l.id}>
                <td>{l.description}</td>
                <td>{l.hours}</td>
                <td>{money(l.rate)}</td>
                <td>{money(l.hours * l.rate)}</td>
                <td>
                  <button className="btn btn-ghost" onClick={() => removeLabor(l.id)}>
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr auto', gap: 8, marginTop: 8 }}>
          <Select value={servicePick} onChange={(e) => setServicePick(e.target.value)}>
            <option value="">Flat-fee service…</option>
            {SERVICE_PRESETS.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label} — {money(p.amount)}
              </option>
            ))}
          </Select>
          <Button variant="secondary" onClick={addServicePreset} disabled={!servicePick}>
            Add service
          </Button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 8, marginTop: 8 }}>
          <Input placeholder="Replace front left arm assembly" value={laborDesc} onChange={(e) => setLaborDesc(e.target.value)} />
          <Input placeholder="Hrs" value={laborHours} onChange={(e) => setLaborHours(e.target.value)} />
          <Input
            placeholder="Rate"
            value={laborRate}
            onChange={(e) => {
              setRateTouched(true)
              setLaborRate(e.target.value)
            }}
          />
          <Button variant="secondary" onClick={addLabor}>
            Add
          </Button>
        </div>

        <h5 style={{ marginTop: 24 }}>Parts pulled from inventory — {partsCount} items</h5>
        <table className="table">
          <thead>
            <tr>
              <th>SKU / part</th>
              <th>Qty</th>
              <th>Price</th>
              <th>Amount</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {partLines.map((p) => (
              <Fragment key={p.id}>
                <tr>
                  <td>{p.sku ? `${p.sku} — ${p.name}` : p.name}</td>
                  <td>{p.qty}</td>
                  <td>{money(p.price)}</td>
                  <td>{money(p.qty * p.price)}</td>
                  <td>
                    <button className="btn btn-ghost" title="Return to stock" onClick={() => returnLine(p.id)}>
                      ×
                    </button>
                  </td>
                </tr>
                {p.kit && (
                  <tr>
                    <td colSpan={5} style={{ paddingLeft: 20, borderLeft: '2px solid var(--color-divider)', fontSize: 12 }}>
                      Includes:{' '}
                      {p.kit.map((k) => `${k.qty} × ${k.sku}  ${k.name}`).join(', ')}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
          <Select
            value={aircraft}
            onChange={(e) => {
              setAircraft(e.target.value)
              setSection('')
              setSkuText('')
            }}
          >
            {AIRCRAFT.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </Select>
          <Select value={section} onChange={(e) => setSection(e.target.value)}>
            <option value="">All sections ({scopedParts.length})</option>
            {sections.map(([cat, count]) => (
              <option key={cat} value={cat}>
                {cat} ({count})
              </option>
            ))}
          </Select>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 8, marginTop: 8 }}>
          <Input
            list="part-lookup"
            placeholder={`Search ${scopedParts.length} items…`}
            value={skuText}
            onChange={(e) => setSkuText(e.target.value)}
          />
          <datalist id="part-lookup">
            {searchParts(scopedParts, skuText).map((p) => (
              <option key={p.sku} value={`${p.sku} — ${p.name}`}>
                {p.category === 'Service' ? `service, ${money(p.price)}` : `${p.qty_on_hand} on hand, ${money(p.price)}`}
              </option>
            ))}
          </datalist>
          <Input value={pullQty} onChange={(e) => setPullQty(e.target.value)} />
          <Button variant="secondary" onClick={pullPart}>
            Pull
          </Button>
        </div>
        <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>
          Pulling a part decrements on-hand stock immediately.
        </div>

        {bundles.length > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 8, marginTop: 8 }}>
            <Select value={bundlePick} onChange={(e) => setBundlePick(e.target.value)}>
              <option value="">Add a bundle…</option>
              {bundles.map((b) => (
                <option key={b.bundle_id} value={b.bundle_id}>
                  {b.name} — {money(b.retail_total)}
                </option>
              ))}
            </Select>
            <Input value={bundleQty} onChange={(e) => setBundleQty(e.target.value)} />
            <Button variant="secondary" onClick={pullBundle}>
              Pull kit
            </Button>
          </div>
        )}
        {flash && <div style={{ color: 'var(--color-accent)', fontSize: 12, marginTop: 6 }}>{flash}</div>}

        <div style={{ borderTop: '2px solid var(--color-divider)', marginTop: 20, paddingTop: 12 }}>
          <Row label="Labor" value={money(laborTotal)} />
          <Row label="Parts" value={money(partsTotal)} />
          <Row label={`Tax (${taxable ? `${(settings.tax_rate * 100).toFixed(1)}%` : 'exempt'})`} value={taxable ? money(tax) : 'exempt'} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, fontWeight: 800, marginTop: 8 }}>
            <span>Total</span>
            <span>{money(grand)}</span>
          </div>
          {invoiceId ? (
            <Button variant="secondary" block onClick={() => navigate(`/invoices/${invoiceId}`)}>
              View invoice {invoiceId}
            </Button>
          ) : (
            <>
              {ticket.status === 'invoiced' && (
                <p style={{ fontSize: 13, margin: '0 0 8px' }}>
                  <strong>Closed without an invoice.</strong> To reopen it, pick another stage.
                </p>
              )}
              <Button variant={ticket.status === 'invoiced' ? 'secondary' : 'primary'} block onClick={createInvoice}>
                {ticket.status === 'invoiced' ? 'Create an invoice after all' : <>Create invoice &amp; move to Invoiced</>}
              </Button>
              {ticket.status !== 'invoiced' && (
                <Button variant="ghost" block onClick={() => setCloseOpen(true)}>
                  Close without invoice
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {closeOpen && (
        <Dialog
          title={`Close ${ticket.id} without an invoice?`}
          onClose={() => setCloseOpen(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setCloseOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" disabled={ticketTimers.length > 0} onClick={closeWithoutInvoice}>
                Close without invoice
              </Button>
            </>
          }
        >
          {ticketTimers.length > 0 ? (
            <p>Someone still has a timer running on this ticket. Stop it first so the hours are saved.</p>
          ) : (
            <p>
              Use this for our own drones or work we aren't billing. Nothing goes to QuickBooks. The notes, labor and parts stay in the
              drone's history{partsCount > 0 ? ', and the parts used stay out of stock' : ''}.
            </p>
          )}
        </Dialog>
      )}

      {deleteOpen && (
        <Dialog
          title={`Delete ${ticket.id}?`}
          onClose={() => setDeleteOpen(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={deleteTicket}>
                Delete ticket
              </Button>
            </>
          }
        >
          <p>This removes the ticket entirely. Only available while it's still in Intake.</p>
          {deleteError && <div style={{ color: 'var(--color-accent)', fontSize: 12 }}>{deleteError}</div>}
        </Dialog>
      )}
    </div>
  )

  function Row({ label, value }: { label: string; value: string }) {
    return (
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
        <span className="muted">{label}</span>
        <span>{value}</span>
      </div>
    )
  }
}
