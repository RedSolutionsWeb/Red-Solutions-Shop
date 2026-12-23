import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { money } from '../lib/money'
import { normalizeSerial, serialMatcher } from '../lib/serials'
import type { Customer, Invoice, LaborLine, PartLine, Ticket, Warranty } from '../lib/types'
import { Button } from '../ui/Button'
import { Field, Input } from '../ui/Field'
import { Logo } from '../ui/Logo'

const WARRANTY_LABEL: Record<Warranty, string> = { none: 'Billable', warranty: 'Warranty', insurance: 'Insurance' }

interface Drone {
  serial: string
  nickname: string
  title: string
  customer: string
}

interface ServiceEvent {
  ticket: Ticket
  customerName: string
  labor: LaborLine[]
  parts: PartLine[]
  invoice: Invoice | null
}

export function DroneHistory() {
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('serial') ?? '')
  const [drones, setDrones] = useState<Drone[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [events, setEvents] = useState<ServiceEvent[]>([])
  const [loading, setLoading] = useState(false)

  /** Every drone we've had a ticket for, under whoever brought it in last. */
  async function loadDrones() {
    const { data } = await supabase
      .from('tickets')
      .select('serial, nickname, make, model, customers(name)')
      .is('deleted_at', null)
      .not('serial', 'is', null)
      .order('opened_at', { ascending: false })
    const tickets = (data ?? []) as unknown as (Pick<Ticket, 'serial' | 'nickname' | 'make' | 'model'> & { customers: { name: string } | null })[]
    const match = serialMatcher(tickets)
    const seen = new Map<string, Drone>()
    for (const t of tickets) {
      const key = match(t.serial)
      if (!key) continue
      const had = seen.get(key)
      if (had) had.nickname ||= t.nickname?.trim() ?? ''
      else
        seen.set(key, {
          serial: key,
          nickname: t.nickname?.trim() ?? '',
          title: [t.make, t.model].filter(Boolean).join(' '),
          customer: t.customers?.name ?? 'No customer',
        })
    }
    setDrones([...seen.values()])
  }

  const shown = useMemo(() => {
    const q = normalizeSerial(query)
    return drones.filter((d) => `${d.serial} ${d.nickname} ${d.customer}`.toUpperCase().includes(q))
  }, [drones, query])
  const byCustomer = useMemo(() => {
    const map = new Map<string, Drone[]>()
    for (const d of [...shown].sort((a, b) => a.customer.localeCompare(b.customer) || a.serial.localeCompare(b.serial)))
      map.set(d.customer, [...(map.get(d.customer) ?? []), d])
    return [...map]
  }, [shown])

  async function loadHistory(serial: string) {
    setLoading(true)

    const { data: allTickets } = await supabase
      .from('tickets')
      .select('*')
      .is('deleted_at', null)
      .not('serial', 'is', null)
    const match = serialMatcher((allTickets as Ticket[] | null) ?? [])
    const key = match(serial)
    setSelected(key)
    const tickets = (allTickets as Ticket[] | null)?.filter((t) => t.serial && match(t.serial) === key) ?? []
    tickets.sort((a, b) => a.opened_at.localeCompare(b.opened_at))

    const ticketIds = tickets.map((t) => t.id)
    const customerIds = [...new Set(tickets.map((t) => t.customer_id).filter((id): id is number => id != null))]

    const [customersRes, laborRes, partsRes, invoicesRes] = await Promise.all([
      customerIds.length
        ? supabase.from('customers').select('*').in('id', customerIds)
        : Promise.resolve({ data: [] as Customer[] }),
      ticketIds.length
        ? supabase.from('labor_lines').select('*').in('ticket_id', ticketIds)
        : Promise.resolve({ data: [] as LaborLine[] }),
      ticketIds.length
        ? supabase.from('part_lines').select('*').in('ticket_id', ticketIds)
        : Promise.resolve({ data: [] as PartLine[] }),
      ticketIds.length
        ? supabase.from('invoices').select('*').in('ticket_id', ticketIds)
        : Promise.resolve({ data: [] as Invoice[] }),
    ])

    const customers = (customersRes.data as Customer[] | null) ?? []
    const labor = (laborRes.data as LaborLine[] | null) ?? []
    const parts = (partsRes.data as PartLine[] | null) ?? []
    const invoices = (invoicesRes.data as Invoice[] | null) ?? []

    const custName = new Map(customers.map((c) => [c.id, c.name]))
    const invByTicket = new Map(invoices.filter((i) => !i.voided_at).map((i) => [i.ticket_id, i]))

    setEvents(
      tickets.map((t) => ({
        ticket: t,
        customerName: (t.customer_id && custName.get(t.customer_id)) || '—',
        labor: labor.filter((l) => l.ticket_id === t.id),
        parts: parts.filter((p) => p.ticket_id === t.id),
        invoice: invByTicket.get(t.id) ?? null,
      })),
    )
    setLoading(false)
  }

  useEffect(() => {
    const initial = searchParams.get('serial')
    if (initial) loadHistory(initial)
    loadDrones()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const drone = events[0]?.ticket
  const latestNickname = [...events].reverse().find((e) => e.ticket.nickname)?.ticket.nickname
  const totalBilled = events.reduce((s, e) => s + (e.invoice?.total ?? 0), 0)

  return (
    <div>
      <div className="no-print" style={{ maxWidth: 800 }}>
        <h2 style={{ margin: 0 }}>Drone service history</h2>
        <p className="muted" style={{ marginTop: 4 }}>
          Click a drone to see every ticket and invoice for it — handy to print off when a drone changes hands.
        </p>
        <div style={{ maxWidth: 360, marginTop: 12 }}>
          <Field label="Find a drone">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && shown.length === 1 && loadHistory(shown[0].serial)}
              placeholder="Serial, nickname or customer"
            />
          </Field>
        </div>

        <div style={{ marginTop: 12, maxHeight: 280, overflowY: 'auto' }}>
          {byCustomer.map(([customer, list]) => (
            <div key={customer} style={{ display: 'flex', gap: 12, padding: '4px 0', borderBottom: '1px solid var(--color-divider)', fontSize: 12 }}>
              <div className="muted" style={{ flex: '0 0 190px', padding: '3px 0' }}>{customer}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {list.map((d) => {
                  const active = selected === d.serial
                  return (
                    <button
                      key={d.serial}
                      type="button"
                      title={d.title}
                      disabled={loading}
                      onClick={() => loadHistory(d.serial)}
                      style={{
                        font: 'inherit',
                        padding: '3px 8px',
                        cursor: 'pointer',
                        border: '1px solid var(--color-divider)',
                        background: active ? 'var(--color-accent)' : 'transparent',
                        color: active ? 'var(--color-bg)' : 'inherit',
                      }}
                    >
                      {d.serial}
                      {d.nickname && ` "${d.nickname}"`}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          {drones.length > 0 && shown.length === 0 && <p className="muted">No drone matches that.</p>}
        </div>

        {selected && events.length === 0 && !loading && (
          <p className="muted" style={{ marginTop: 12 }}>No service tickets found for that serial.</p>
        )}
      </div>

      {events.length > 0 && (
        <div className="card elev-md" style={{ maxWidth: 800, margin: '24px auto', padding: 32 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <div>
              <Logo height={56} />
              <p style={{ fontSize: 12 }}>
                Drone service &amp; repair
                <br />
                48303 115th Ave, Leigh NE 68643
              </p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="kicker">Service history</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>
                {[drone?.make, drone?.model].filter(Boolean).join(' ') || '—'}
                {latestNickname ? ` "${latestNickname}"` : ''}
              </div>
              <div className="muted" style={{ fontSize: 12 }}>S/N {selected}</div>
            </div>
          </div>

          <Button className="no-print" variant="secondary" style={{ marginTop: 16 }} onClick={() => window.print()}>
            Print
          </Button>

          <hr className="hr" />

          {events.map((e) => (
            <div key={e.ticket.id} style={{ marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid var(--color-divider)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <strong>{e.ticket.opened_at.slice(0, 10)}</strong>
                <span className="muted" style={{ fontSize: 12 }}>
                  <Link to={`/tickets/${e.ticket.id}`}>Ticket {e.ticket.id}</Link> · {e.customerName} · {WARRANTY_LABEL[e.ticket.warranty]}
                </span>
              </div>
              {e.ticket.issue && <div style={{ marginTop: 4 }}>{e.ticket.issue}</div>}
              {e.labor.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 13 }}>
                  <span className="kicker">Labor</span>
                  <div>{e.labor.map((l) => `${l.description} (${l.hours}h)`).join(', ')}</div>
                </div>
              )}
              {e.parts.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 13 }}>
                  <span className="kicker">Parts replaced</span>
                  <div>{e.parts.map((p) => `${p.qty} × ${p.name}`).join(', ')}</div>
                </div>
              )}
              <div style={{ marginTop: 6, fontSize: 13 }}>
                {e.invoice ? `Invoice ${e.invoice.id} — ${money(e.invoice.total)}` : 'Not invoiced'}
              </div>
            </div>
          ))}

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 800, marginTop: 8 }}>
            <span>{events.length} service {events.length === 1 ? 'event' : 'events'}</span>
            <span>Total billed {money(totalBilled)}</span>
          </div>
        </div>
      )}
    </div>
  )
}
