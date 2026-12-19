import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useShopSettings } from '../lib/useShopSettings'
import type { Customer, LaborLine, PartLine, Ticket } from '../lib/types'
import { money } from '../lib/money'
import { Button } from '../ui/Button'
import { Logo } from '../ui/Logo'

export function TicketQuote() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const settings = useShopSettings()
  const [ticket, setTicket] = useState<Ticket | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [labor, setLabor] = useState<LaborLine[]>([])
  const [partLines, setPartLines] = useState<PartLine[]>([])

  useEffect(() => {
    async function load() {
      if (!id) return
      const [tRes, laborRes, linesRes] = await Promise.all([
        supabase.from('tickets').select('*').eq('id', id).maybeSingle(),
        supabase.from('labor_lines').select('*').eq('ticket_id', id).order('id'),
        supabase.from('part_lines').select('*').eq('ticket_id', id).order('id'),
      ])
      if (!tRes.data) {
        navigate('/')
        return
      }
      setTicket(tRes.data as Ticket)
      setLabor((laborRes.data as LaborLine[]) ?? [])
      setPartLines((linesRes.data as PartLine[]) ?? [])
      if (tRes.data.customer_id) {
        const { data } = await supabase.from('customers').select('*').eq('id', tRes.data.customer_id).single()
        setCustomer(data as Customer)
      }
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  if (!ticket) return null

  const laborTotal = labor.reduce((s, l) => s + Number(l.hours) * Number(l.rate), 0)
  const partsTotal = partLines.reduce((s, p) => s + Number(p.qty) * Number(p.price), 0)
  const subtotal = laborTotal + partsTotal
  const exempt = ticket.warranty !== 'none' || Boolean(customer?.tax_exempt)
  const tax = exempt ? 0 : Math.round(subtotal * settings.tax_rate * 100) / 100
  const total = subtotal + tax

  return (
    <div>
      <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <Button variant="ghost" onClick={() => navigate(`/tickets/${ticket.id}`)}>
          ← Back to ticket
        </Button>
        <Button variant="secondary" onClick={() => window.print()}>
          Print / save as PDF
        </Button>
      </div>

      <div className="card elev-md" style={{ maxWidth: 800, margin: '16px auto', padding: 32 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <div>
            <Logo height={56} />
            <p style={{ fontSize: 12 }}>
              Drone service &amp; repair
              <br />
              48303 115th Ave, Leigh NE 68643
            </p>
            <div className="kicker">Quote for</div>
            <div>{customer?.name ?? '—'}</div>
            <div className="muted" style={{ fontSize: 12 }}>
              {customer?.email}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="kicker">Repair quote</div>
            <div style={{ fontSize: 26, fontWeight: 800 }}>{ticket.id}</div>
            <div className="muted" style={{ fontSize: 12 }}>
              {new Date().toLocaleDateString()}
              <br />
              Estimate only — not a bill
            </div>
          </div>
        </div>

        {(ticket.make || ticket.model || ticket.nickname || ticket.serial) && (
          <div style={{ marginTop: 12 }}>
            <div className="kicker">Drone</div>
            <div>
              {[ticket.make, ticket.model].filter(Boolean).join(' ') || '—'}
              {ticket.nickname ? ` "${ticket.nickname}"` : ''}
              {ticket.serial ? ` — S/N ${ticket.serial}` : ''}
            </div>
          </div>
        )}

        {ticket.issue && (
          <div style={{ marginTop: 12 }}>
            <div className="kicker">Reported issue</div>
            <div>{ticket.issue}</div>
          </div>
        )}

        <hr className="hr" />

        <table className="table">
          <thead>
            <tr>
              <th>Description</th>
              <th>Qty</th>
              <th>Rate</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {labor.map((l) => (
              <tr key={`labor-${l.id}`}>
                <td>{l.description}</td>
                <td>{l.hours}</td>
                <td>{money(l.rate)}</td>
                <td>{money(l.hours * l.rate)}</td>
              </tr>
            ))}
            {partLines.map((p) => (
              <tr key={`part-${p.id}`}>
                <td>{p.name}</td>
                <td>{p.qty}</td>
                <td>{money(p.price)}</td>
                <td>{money(p.qty * p.price)}</td>
              </tr>
            ))}
            {labor.length === 0 && partLines.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  No labor or parts entered yet
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div style={{ marginLeft: 'auto', width: 260, marginTop: 16 }}>
          <Row label="Subtotal" value={money(subtotal)} />
          <Row
            label={exempt ? 'Sales tax (exempt)' : `Sales tax (${(settings.tax_rate * 100).toFixed(1)}%)`}
            value={exempt ? 'exempt' : money(tax)}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, fontWeight: 800, marginTop: 6 }}>
            <span>Estimated total</span>
            <span>{money(total)}</span>
          </div>
        </div>

        <p className="muted no-print" style={{ fontSize: 11, marginTop: 16 }}>
          This is an estimate based on diagnosis so far — final pricing may change if more work or parts turn out to
          be needed once repair begins. Please confirm you're OK with this estimate before we proceed.
        </p>
      </div>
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
