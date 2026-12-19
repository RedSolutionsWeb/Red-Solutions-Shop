import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useReload } from './ReloadContext'
import { useToast } from '../ui/Toast'
import type {
  PoReceipt,
  PoReceivingIssue,
  PurchaseOrder,
  PurchaseOrderLine,
  PurchaseOrderStatus,
  ReceivingIssueKind,
  ReceivingTodo,
} from '../lib/types'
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
const toCome = (l: PurchaseOrderLine) => Math.max(l.qty_ordered - l.qty_received - (l.qty_closed ?? 0), 0)

export const issueLabel: Record<ReceivingIssueKind, string> = {
  short: 'Short (less came than the packing slip)',
  damaged: 'Damaged',
  wrong_part: 'Wrong part sent',
  extra: 'Extra sent (more than ordered)',
  other: 'Something else',
}
const issueShort: Record<ReceivingIssueKind, string> = { short: 'Short', damaged: 'Damaged', wrong_part: 'Wrong part', extra: 'Extra', other: 'Problem' }

const todoLabel: Record<ReceivingTodo['kind'], string> = { late: 'Late', probably_here: 'Probably here', problem: 'Problem' }

export function PurchaseOrders() {
  const navigate = useNavigate()
  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const [lines, setLines] = useState<PurchaseOrderLine[]>([])
  const [todo, setTodo] = useState<ReceivingTodo[]>([])
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    supabase.from('purchase_orders').select('*').order('created_at', { ascending: false }).then(({ data }) => setOrders((data as PurchaseOrder[]) ?? []))
    supabase.from('purchase_order_lines').select('*').then(({ data }) => setLines((data as PurchaseOrderLine[]) ?? []))
    supabase.from('receiving_todo').select('*').then(({ data }) => setTodo((data as ReceivingTodo[]) ?? []))
  }, [])

  const list = orders.filter((o) => showAll || o.status === 'ordered' || o.status === 'partial')
  const summary = (poId: number) => {
    const ls = lines.filter((l) => l.po_id === poId)
    const first = ls.slice(0, 2).map((l) => `${l.qty_ordered} × ${l.description}`).join(', ')
    return ls.length > 2 ? `${first} +${ls.length - 2} more` : first
  }
  const openIssues = (poId: number) => todo.filter((t) => t.po_id === poId && t.kind === 'problem').length

  return (
    <div>
      <h2 style={{ margin: 0 }}>Incoming orders</h2>
      <p className="muted" style={{ marginTop: 4 }}>
        When a shipment shows up, open its order and check in what's in the box — inventory updates right then. If something's
        wrong, use <b>Report a problem</b> so the office can take it up with the vendor. Orders are placed in the Books.
      </p>

      {todo.length > 0 && (
        <div className="card" style={{ marginTop: 12, padding: 14, borderLeft: '4px solid var(--color-accent)' }}>
          <b>Needs checking in or sorting out ({todo.length})</b>
          <table className="table" style={{ marginTop: 8 }}>
            <tbody>
              {todo.map((t, i) => (
                <tr key={i} style={{ cursor: 'pointer' }} onClick={() => navigate(`/purchase-orders/${t.po_id}`)}>
                  <td style={{ width: 110 }}>
                    <Tag variant={t.kind === 'problem' ? 'outline' : 'accent'}>{todoLabel[t.kind]}</Tag>
                  </td>
                  <td style={{ width: 150 }}>
                    PO #{t.po_id} · {t.vendor}
                  </td>
                  <td style={{ fontSize: 13 }}>
                    {t.description ? <b>{t.description} — </b> : null}
                    {t.detail}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, marginTop: 12 }}>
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
              <td>
                {statusTag(o.status)} {openIssues(o.id) > 0 && <Tag variant="outline">{openIssues(o.id)} problem</Tag>}
              </td>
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
  const [receipts, setReceipts] = useState<PoReceipt[]>([])
  const [issues, setIssues] = useState<PoReceivingIssue[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [receiveText, setReceiveText] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)
  // problem form: line id, 0 = the whole shipment, null = closed
  const [problemFor, setProblemFor] = useState<number | null>(null)
  const [problem, setProblem] = useState<{ kind: ReceivingIssueKind; qty: string; note: string }>({ kind: 'short', qty: '', note: '' })

  async function load() {
    if (!id) return
    const [{ data: o }, { data: ls }, { data: rs }, { data: is }, { data: ps }] = await Promise.all([
      supabase.from('purchase_orders').select('*').eq('id', id).single(),
      supabase.from('purchase_order_lines').select('*').eq('po_id', id).order('id'),
      supabase.from('po_receipts').select('*').eq('po_id', id).order('received_at', { ascending: false }),
      supabase.from('po_receiving_issues').select('*').eq('po_id', id).order('reported_at', { ascending: false }),
      supabase.from('profiles').select('id, name'),
    ])
    setOrder(o as PurchaseOrder)
    setLines((ls as PurchaseOrderLine[]) ?? [])
    setReceipts((rs as PoReceipt[]) ?? [])
    setIssues((is as PoReceivingIssue[]) ?? [])
    setNames(Object.fromEntries(((ps as { id: string; name: string }[]) ?? []).map((p) => [p.id, p.name])))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const left = useMemo(() => lines.reduce((s, l) => s + toCome(l), 0), [lines])
  const lineName = (lineId: number | null) => {
    const l = lines.find((x) => x.id === lineId)
    return l ? `${l.sku} ${l.description}` : 'Whole shipment'
  }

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
    toast('Checked in — inventory updated')
    bump()
    load()
  }

  async function receiveAll() {
    if (!confirmAll) {
      setConfirmAll(true)
      return
    }
    setConfirmAll(false)
    setBusy(true)
    let done = 0
    for (const l of lines) {
      const q = toCome(l)
      if (q <= 0) continue
      const { error: err } = await supabase.rpc('receive_purchase_order_line', { p_line_id: l.id, p_qty: q })
      if (err) {
        setError(`${l.sku}: ${err.message}`)
        break
      }
      done++
    }
    setBusy(false)
    if (done) {
      toast(`Checked in ${done} line${done === 1 ? '' : 's'} — inventory updated`)
      bump()
    }
    load()
  }

  async function sendProblem() {
    if (problemFor === null || !id) return
    const qty = problem.qty === '' ? null : Number(problem.qty)
    if (qty !== null && (!Number.isFinite(qty) || qty <= 0)) {
      setError('Quantity must be more than 0, or leave it empty')
      return
    }
    setBusy(true)
    const { error: err } = await supabase.rpc('report_receiving_issue', {
      p_po_id: Number(id),
      p_line_id: problemFor === 0 ? null : problemFor,
      p_kind: problem.kind,
      p_qty: qty,
      p_note: problem.note,
    })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    setError('')
    setProblemFor(null)
    setProblem({ kind: 'short', qty: '', note: '' })
    toast('Problem sent to the office')
    load()
  }

  if (!order) return null
  const closed = order.status === 'received' || order.status === 'cancelled'
  const openIssues = issues.filter((i) => i.status === 'open')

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
              <th>Checked in</th>
              <th>Still to come</th>
              {!closed && <th>Check in</th>}
              {order.status !== 'cancelled' && <th />}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const remaining = toCome(l)
              const lineDone = remaining <= 0
              return (
                <tr key={l.id}>
                  <td>{l.sku}</td>
                  <td>
                    {l.description}
                    {(l.qty_closed ?? 0) > 0 && (
                      <div className="muted" style={{ fontSize: 12 }}>
                        {l.qty_closed} not coming — {l.closed_reason}
                      </div>
                    )}
                  </td>
                  <td>{l.qty_ordered}</td>
                  <td style={{ fontWeight: lineDone ? 700 : 400, color: lineDone ? 'var(--color-accent)' : undefined }}>{l.qty_received}</td>
                  <td>{lineDone ? <span className="muted">—</span> : remaining}</td>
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
                            Check in
                          </Button>
                        </div>
                      )}
                    </td>
                  )}
                  {order.status !== 'cancelled' && (
                    <td>
                      <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => setProblemFor(l.id)}>
                        Report a problem
                      </button>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>

        {!closed && (
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
            <Button onClick={receiveAll} disabled={busy || left === 0}>
              {confirmAll ? `Yes — check in all ${left}` : 'Everything arrived: check it all in'}
            </Button>
            {confirmAll && (
              <button className="btn btn-ghost" onClick={() => setConfirmAll(false)}>
                Cancel
              </button>
            )}
            <span className="muted" style={{ fontSize: 12 }}>
              {left} still to come. Count what's in the box; if only some came, type the number on that line. Empty box + Check in = all
              that's left on the line.
            </span>
          </div>
        )}
        {order.status !== 'cancelled' && (
          <button className="btn btn-ghost" style={{ fontSize: 12, marginTop: 8, padding: 0 }} onClick={() => setProblemFor(0)}>
            Problem with the whole shipment?
          </button>
        )}

        {problemFor !== null && (
          <div className="card" style={{ marginTop: 12, padding: 14 }}>
            <b>Report a problem — {lineName(problemFor === 0 ? null : problemFor)}</b>
            <div style={{ display: 'grid', gridTemplateColumns: '260px 100px 1fr', gap: 8, marginTop: 8 }}>
              <select className="input" value={problem.kind} onChange={(e) => setProblem({ ...problem, kind: e.target.value as ReceivingIssueKind })}>
                {(Object.keys(issueLabel) as ReceivingIssueKind[]).map((k) => (
                  <option key={k} value={k}>
                    {issueLabel[k]}
                  </option>
                ))}
              </select>
              <input
                className="input"
                type="number"
                min={0}
                placeholder="How many"
                value={problem.qty}
                onChange={(e) => setProblem({ ...problem, qty: e.target.value })}
              />
              <input
                className="input"
                placeholder="What happened (e.g. slip says 10, box had 6)"
                value={problem.note}
                onChange={(e) => setProblem({ ...problem, note: e.target.value })}
              />
            </div>
            <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>
              Only check in what's usable. Damaged or wrong parts stay out of stock until the office decides.
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <Button onClick={sendProblem} disabled={busy}>
                Send to the office
              </Button>
              <button className="btn btn-ghost" onClick={() => setProblemFor(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {issues.length > 0 && (
          <>
            <h4 style={{ marginTop: 20 }}>Problems {openIssues.length > 0 && <Tag variant="outline">{openIssues.length} open</Tag>}</h4>
            <table className="table">
              <tbody>
                {issues.map((i) => (
                  <tr key={i.id}>
                    <td style={{ width: 90 }}>{new Date(i.reported_at).toLocaleDateString()}</td>
                    <td>
                      <b>{issueShort[i.kind]}</b>
                      {i.qty ? ` ${i.qty}` : ''} · {lineName(i.po_line_id)}
                      {i.note && <div style={{ fontSize: 12 }}>{i.note}</div>}
                    </td>
                    <td style={{ fontSize: 12 }}>{i.reported_by ? names[i.reported_by] ?? '' : ''}</td>
                    <td style={{ fontSize: 12 }}>
                      {i.status === 'open' ? <Tag variant="accent">Waiting on the office</Tag> : <>Handled: {i.resolution}</>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        <h4 style={{ marginTop: 20 }}>Checked in</h4>
        {receipts.length === 0 ? (
          <p className="muted" style={{ fontSize: 13 }}>Nothing checked in yet.</p>
        ) : (
          <table className="table">
            <tbody>
              {receipts.map((r) => (
                <tr key={r.id}>
                  <td style={{ width: 170 }}>{new Date(r.received_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td>
                    {r.qty} × {lineName(r.po_line_id)}
                  </td>
                  <td style={{ fontSize: 12 }}>{r.received_by ? names[r.received_by] ?? '' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
