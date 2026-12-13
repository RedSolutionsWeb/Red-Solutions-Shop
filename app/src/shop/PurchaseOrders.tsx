import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useReload } from './ReloadContext'
import { useToast } from '../ui/Toast'
import type { PurchaseOrder, PurchaseOrderLine, PurchaseOrderStatus } from '../lib/types'
import { Button } from '../ui/Button'
import { Tag } from '../ui/Tag'

// Purchase orders are made, priced and paid in the Books (Purchase orders). The shop
// only sees what's coming and checks it in when it arrives — no prices here.

function statusTag(s: PurchaseOrderStatus) {
  if (s === 'ordered') return <Tag variant="outline">On order</Tag>
  if (s === 'partial') return <Tag variant="accent">Partly received</Tag>
  if (s === 'cancelled') return <Tag variant="outline">Cancelled</Tag>
  return <Tag variant="neutral">Received</Tag>
}

const todayIso = () => new Date().toLocaleDateString('en-CA')
const fmtDate = (d: string | null) => (d ? new Date(d + 'T12:00:00').toLocaleDateString() : '—')
const isLate = (o: PurchaseOrder) => !!o.expected_date && (o.status === 'ordered' || o.status === 'partial') && o.expected_date < todayIso()

export function PurchaseOrders() {
  const navigate = useNavigate()
  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const [lines, setLines] = useState<PurchaseOrderLine[]>([])
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    supabase.from('purchase_orders').select('*').order('created_at', { ascending: false }).then(({ data }) => setOrders((data as PurchaseOrder[]) ?? []))
    supabase.from('purchase_order_lines').select('*').then(({ data }) => setLines((data as PurchaseOrderLine[]) ?? []))
  }, [])

  const list = orders.filter((o) => showAll || o.status === 'ordered' || o.status === 'partial')
  const summary = (poId: number) => {
    const ls = lines.filter((l) => l.po_id === poId)
    const first = ls.slice(0, 2).map((l) => `${l.qty_ordered} × ${l.description}`).join(', ')
    return ls.length > 2 ? `${first} +${ls.length - 2} more` : first
  }

  return (
    <div>
      <h2 style={{ margin: 0 }}>Incoming orders</h2>
      <p className="muted" style={{ marginTop: 4 }}>
        What's been ordered and is on the way. When it shows up, open the order and receive each line — inventory updates right then.
        Orders are placed in the Books.
      </p>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, marginTop: 8 }}>
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show received and cancelled orders
      </label>

      <table className="table" style={{ marginTop: 12 }}>
        <thead>
          <tr>
            <th>PO</th>
            <th>From</th>
            <th>What's coming</th>
            <th>Ordered</th>
            <th>Expected</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {list.map((o) => (
            <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/purchase-orders/${o.id}`)}>
              <td>#{o.id}</td>
              <td>{o.vendor}</td>
              <td style={{ fontSize: 13 }}>{summary(o.id)}</td>
              <td>{fmtDate(o.ordered_date)}</td>
              <td style={isLate(o) ? { color: 'var(--color-accent)', fontWeight: 700 } : undefined}>
                {fmtDate(o.expected_date)}
                {isLate(o) ? ' · late' : ''}
              </td>
              <td>{statusTag(o.status)}</td>
              <td>
                <button className="btn btn-ghost">Open</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.length === 0 && <div className="muted" style={{ padding: 16 }}>Nothing on the way.</div>}
    </div>
  )
}

export function PurchaseOrderDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const toast = useToast()
  const { bump } = useReload()

  const [order, setOrder] = useState<PurchaseOrder | null>(null)
  const [lines, setLines] = useState<PurchaseOrderLine[]>([])
  const [receiveText, setReceiveText] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    if (!id) return
    const [{ data: o }, { data: ls }] = await Promise.all([
      supabase.from('purchase_orders').select('*').eq('id', id).single(),
      supabase.from('purchase_order_lines').select('*').eq('po_id', id).order('id'),
    ])
    setOrder(o as PurchaseOrder)
    setLines((ls as PurchaseOrderLine[]) ?? [])
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const left = useMemo(() => lines.reduce((s, l) => s + Math.max(l.qty_ordered - l.qty_received, 0), 0), [lines])

  async function receiveLine(lineId: number, fallback: number) {
    const text = receiveText[lineId]
    const qty = text === undefined || text === '' ? fallback : Number(text)
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Enter a quantity greater than 0')
      return
    }
    setBusy(true)
    const { error: err } = await supabase.rpc('receive_purchase_order_line', { p_line_id: lineId, p_qty: qty })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    setError('')
    setReceiveText((prev) => ({ ...prev, [lineId]: '' }))
    toast('Received — inventory updated')
    bump()
    load()
  }

  if (!order) return null
  const closed = order.status === 'received' || order.status === 'cancelled'

  return (
    <div>
      <Button variant="ghost" onClick={() => navigate('/purchase-orders')}>
        ← Incoming orders
      </Button>
      <div className="card elev-md" style={{ marginTop: 16, padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h3 style={{ margin: 0 }}>
              PO #{order.id} · {order.vendor}
            </h3>
            <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
              Ordered {fmtDate(order.ordered_date)}
              {order.supplier_ref ? ` · supplier order ${order.supplier_ref}` : ''}
            </p>
            <p style={{ fontSize: 13, marginTop: 4 }}>
              Expected:{' '}
              <b style={isLate(order) ? { color: 'var(--color-accent)' } : undefined}>
                {fmtDate(order.expected_date)}
                {isLate(order) ? ' · late' : ''}
              </b>
            </p>
            {order.notes && <p style={{ fontSize: 13, marginTop: 4 }}>{order.notes}</p>}
          </div>
          {statusTag(order.status)}
        </div>

        {error && <div style={{ color: 'var(--color-accent)', fontSize: 12, marginTop: 12 }}>{error}</div>}

        <table className="table" style={{ marginTop: 16 }}>
          <thead>
            <tr>
              <th>SKU</th>
              <th>Part</th>
              <th>Ordered</th>
              <th>Received</th>
              {!closed && <th>Receive</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const remaining = l.qty_ordered - l.qty_received
              const lineDone = remaining <= 0
              return (
                <tr key={l.id}>
                  <td>{l.sku}</td>
                  <td>{l.description}</td>
                  <td>{l.qty_ordered}</td>
                  <td style={{ fontWeight: lineDone ? 700 : 400, color: lineDone ? 'var(--color-accent)' : undefined }}>{l.qty_received}</td>
                  {!closed && (
                    <td>
                      {lineDone ? (
                        <span className="muted" style={{ fontSize: 12 }}>
                          done
                        </span>
                      ) : (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input
                            className="input"
                            style={{ width: 80 }}
                            type="number"
                            min={0}
                            placeholder={`${remaining}`}
                            value={receiveText[l.id] ?? ''}
                            onChange={(e) => setReceiveText((prev) => ({ ...prev, [l.id]: e.target.value }))}
                          />
                          <Button variant="secondary" onClick={() => receiveLine(l.id, remaining)} disabled={busy}>
                            Receive
                          </Button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
        {!closed && (
          <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            {left} still to come. Leave the box empty and click Receive to check in everything that's left on that line.
          </p>
        )}
        {order.status === 'received' && order.received_at && (
          <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            Fully received {new Date(order.received_at).toLocaleString()}.
          </p>
        )}
      </div>
    </div>
  )
}
