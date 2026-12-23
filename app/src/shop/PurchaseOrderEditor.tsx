import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { money } from '../lib/money'
import type { PurchaseOrder, PurchaseOrderLine, PurchaseRequest } from '../lib/types'
import { Button } from '../ui/Button'
import { Field, Input, Select } from '../ui/Field'
import { useToast } from '../ui/Toast'
import { useReload } from './ReloadContext'

interface PartRow { sku: string; name: string; qty_on_hand: number; cost: number | null }
interface Vendor { id: number; name: string }
interface DraftLine { sku: string; name: string; qty: string; cost: string }

const NEW_VENDOR = 'new'
const costText = (c: number | null | undefined) => (Number(c) > 0 ? Number(c).toFixed(2) : '')

/**
 * New or changed purchase order for the owner and sales. Techs get the same form
 * without costs, and it sends a request instead of placing an order.
 */
export function PurchaseOrderEditor() {
  const { id } = useParams<{ id: string }>()
  const [params] = useSearchParams()
  const requestId = params.get('request')
  const navigate = useNavigate()
  const toast = useToast()
  const { bump } = useReload()
  const { identity } = useAuth()
  const role = identity?.kind === 'staff' ? identity.profile.role : null
  const canPlace = role === 'owner' || role === 'sales'

  const [loaded, setLoaded] = useState(false)
  const [parts, setParts] = useState<PartRow[]>([])
  const [vendors, setVendors] = useState<Vendor[]>([])
  const [vendorId, setVendorId] = useState('')
  const [vendorName, setVendorName] = useState('')
  const [supplierRef, setSupplierRef] = useState('')
  const [expected, setExpected] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([])
  const [locked, setLocked] = useState(false)
  const [pick, setPick] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    async function load() {
      const [p, v] = await Promise.all([
        supabase.from('parts_view').select('sku, name, qty_on_hand, cost').order('sku'),
        supabase.from('vendor_names').select('id, name').order('name'),
      ])
      const all = (p.data as PartRow[]) ?? []
      setParts(all)
      setVendors((v.data as Vendor[]) ?? [])
      let failed = p.error ?? v.error
      if (id) {
        const [o, ls] = await Promise.all([
          supabase.from('purchase_orders').select('*').eq('id', id).single(),
          supabase.from('po_lines_view').select('*').eq('po_id', id).order('id'),
        ])
        failed = failed ?? o.error ?? ls.error
        const order = o.data as PurchaseOrder | null
        if (order) {
          setVendorName(order.vendor)
          setSupplierRef(order.supplier_ref ?? '')
          setExpected(order.expected_date ?? '')
          setNotes(order.notes ?? '')
          setLocked(order.status !== 'ordered')
        }
        setLines(((ls.data as PurchaseOrderLine[]) ?? []).map((l) => ({
          sku: l.sku, name: l.description, qty: String(l.qty_ordered), cost: Number(l.cost ?? 0).toFixed(2),
        })))
      } else if (requestId) {
        const r = await supabase.from('purchase_requests').select('*').eq('id', requestId).single()
        failed = failed ?? r.error
        const req = r.data as PurchaseRequest | null
        if (req && req.status !== 'open') setError('This request has already been handled.')
        else if (req) {
          setVendorId(req.vendor_id ? String(req.vendor_id) : '')
          setNotes(req.notes ?? '')
          setLines(req.lines.map((l) => ({
            sku: l.sku, name: l.name, qty: String(l.qty), cost: costText(all.find((x) => x.sku === l.sku)?.cost),
          })))
        }
      }
      if (failed) setError(failed.message)
      setLoaded(true)
    }
    load()
  }, [id, requestId])

  const q = pick.trim().toLowerCase()
  const matches = useMemo(
    () => (q.length < 2 ? [] : parts.filter((p) => p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)).slice(0, 8)),
    [q, parts],
  )
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.cost) || 0), 0)

  function add(p: PartRow) {
    if (!lines.some((l) => l.sku === p.sku)) setLines([...lines, { sku: p.sku, name: p.name, qty: '1', cost: costText(p.cost) }])
    setPick('')
    setError('')
  }
  function change(sku: string, patch: Partial<DraftLine>) {
    setLines(lines.map((l) => (l.sku === sku ? { ...l, ...patch } : l)))
    setError('')
  }

  function problem(): string {
    if (canPlace && !id && !vendorId) return 'Pick the vendor.'
    if (vendorId === NEW_VENDOR && !vendorName.trim()) return "Type the new vendor's name."
    if (!lines.length) return 'Add at least one part.'
    const badQty = lines.find((l) => !(Number(l.qty) > 0))
    if (badQty) return `Enter a quantity for ${badQty.sku}.`
    // A blank cost would leave the part's old cost in place when it arrives.
    const badCost = canPlace && !locked ? lines.find((l) => l.cost.trim() === '' || !(Number(l.cost) >= 0)) : undefined
    return badCost ? `Enter what the vendor charges for ${badCost.sku} (0 if it's free).` : ''
  }

  async function save() {
    const wrong = problem()
    setError(wrong)
    if (wrong) return
    setBusy(true)
    try {
      if (!canPlace) {
        const { error: e } = await supabase.rpc('request_parts', {
          p_vendor_id: vendorId ? Number(vendorId) : null, p_notes: notes,
          p_lines: lines.map((l) => ({ sku: l.sku, qty: Number(l.qty) })),
        })
        if (e) throw e
        toast('Request sent')
        navigate('/purchase-orders')
        return
      }
      const order = {
        supplier_ref: supplierRef, expected_date: expected || null, notes,
        ...(locked ? {} : { lines: lines.map((l) => ({ sku: l.sku, qty: Number(l.qty), cost: Number(l.cost) })) }),
      }
      if (id) {
        const { error: e } = await supabase.schema('erp').rpc('update_purchase_order', { p_po_id: Number(id), p: order })
        if (e) throw e
        toast(`PO #${id} saved`)
        navigate(`/purchase-orders/${id}`)
        return
      }
      let vendor = Number(vendorId)
      if (vendorId === NEW_VENDOR) {
        const { data, error: e } = await supabase.rpc('add_vendor', { p_name: vendorName })
        if (e) throw e
        vendor = Number(data)
      }
      const { data: po, error: e } = await supabase.rpc('place_purchase_order', {
        p: { ...order, vendor_id: vendor }, p_request_id: requestId ? Number(requestId) : null,
      })
      if (e) throw e
      toast(`PO #${po} placed`)
      bump()
      navigate(`/purchase-orders/${po}`)
    } catch (e) {
      setError((e as { message?: string }).message ?? 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  if (!loaded) return null
  const title = !canPlace ? 'Request parts' : id ? `Edit PO #${id}` : requestId ? 'Price and place this request' : 'New purchase order'

  return (
    <div>
      <Button variant="ghost" onClick={() => navigate(id ? `/purchase-orders/${id}` : '/purchase-orders')}>
        ← {id ? `PO #${id}` : 'Purchase orders'}
      </Button>
      <div className="card elev-md" style={{ marginTop: 16, padding: 24, maxWidth: 960 }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        {!canPlace && (
          <p className="muted" style={{ fontSize: 13 }}>List what you need. The office fills in the prices and places the order.</p>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 12 }}>
          <Field label={canPlace ? 'Vendor' : 'Vendor (if you know)'}>
            {id ? (
              <Input value={vendorName} disabled />
            ) : (
              <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                <option value="">{canPlace ? 'Pick a vendor…' : 'Not sure'}</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                {canPlace && <option value={NEW_VENDOR}>+ Add a new vendor</option>}
              </Select>
            )}
          </Field>
          {vendorId === NEW_VENDOR && (
            <Field label="New vendor's name (as it is in QuickBooks)">
              <Input autoFocus value={vendorName} onChange={(e) => setVendorName(e.target.value)} />
            </Field>
          )}
          {canPlace && (
            <>
              <Field label="Vendor's order # (optional)">
                <Input value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} />
              </Field>
              <Field label="Expected to arrive">
                <Input type="date" value={expected} onChange={(e) => setExpected(e.target.value)} />
              </Field>
            </>
          )}
          <Field label="Notes (everyone sees these)">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={canPlace ? '' : 'e.g. for ticket R-1012'} />
          </Field>
        </div>

        {locked && (
          <p className="muted" style={{ fontSize: 13, marginTop: 12 }}>
            Some of this order has arrived, so its parts can't change. Dates and notes still can.
          </p>
        )}
        <table className="table" style={{ marginTop: 16 }}>
          <thead>
            <tr>
              <th>Part</th>
              <th style={{ width: 100 }}>Qty</th>
              {canPlace && <th style={{ width: 130 }}>Cost each</th>}
              {canPlace && <th>Line total</th>}
              {!locked && <th />}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.sku}>
                <td>
                  {l.sku} <span className="muted">{l.name}</span>
                </td>
                <td>
                  <Input type="number" min={1} aria-label={`Quantity of ${l.sku}`} disabled={locked} value={l.qty} onChange={(e) => change(l.sku, { qty: e.target.value })} />
                </td>
                {canPlace && (
                  <td>
                    <Input type="number" min={0} step="0.01" aria-label={`Cost of ${l.sku}`} disabled={locked} value={l.cost} onChange={(e) => change(l.sku, { cost: e.target.value })} />
                  </td>
                )}
                {canPlace && <td>{money((Number(l.qty) || 0) * (Number(l.cost) || 0))}</td>}
                {!locked && (
                  <td>
                    <button className="btn btn-ghost" aria-label={`Remove ${l.sku}`} onClick={() => setLines(lines.filter((x) => x.sku !== l.sku))}>×</button>
                  </td>
                )}
              </tr>
            ))}
            {!lines.length && (
              <tr>
                <td colSpan={5} className="muted">No parts yet. Search below.</td>
              </tr>
            )}
          </tbody>
        </table>

        {!locked && (
          <div style={{ marginTop: 8, maxWidth: 520 }}>
            <Input
              placeholder="Search part number or name…"
              value={pick}
              onChange={(e) => setPick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches.length) add(matches.find((p) => p.sku.toLowerCase() === q) ?? matches[0])
              }}
            />
            {matches.map((p) => (
              <button key={p.sku} className="btn btn-ghost" style={{ display: 'block', textAlign: 'left', fontSize: 13 }} onClick={() => add(p)}>
                {p.sku} {p.name} <span className="muted">({p.qty_on_hand} on hand)</span>
              </button>
            ))}
            {q.length > 1 && !matches.length && (
              <p className="muted" style={{ fontSize: 13 }}>
                No part matches. {canPlace ? 'Add it under Inventory first.' : 'Describe it in the notes, or ask the office to add it.'}
              </p>
            )}
          </div>
        )}

        {canPlace && (
          <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
            Cost is what the vendor charges for one, before freight. Add freight, tariffs and customs on the order after you place it, and
            they're spread into each part's cost when it arrives.
          </p>
        )}
        {error && <div role="alert" style={{ color: 'var(--color-accent)', fontSize: 13, marginTop: 12 }}>{error}</div>}
        <div style={{ marginTop: 16 }}>
          <Button variant="primary" onClick={save} disabled={busy}>
            {!canPlace ? 'Send request' : id ? 'Save changes' : `Place order · ${money(total)}`}
          </Button>
        </div>
      </div>
    </div>
  )
}
