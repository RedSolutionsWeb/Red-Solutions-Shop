import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useToast } from '../ui/Toast'
import type { InventoryCount, InventoryCountLine, PartView, Profile } from '../lib/types'
import { Button } from '../ui/Button'
import { Select } from '../ui/Field'
import { Tag } from '../ui/Tag'
import { Dialog } from '../ui/Dialog'

const AIRCRAFT = [
  { key: '', label: 'All aircraft' },
  { key: 'HD580', label: 'Vector HD580' },
  { key: 'C31', label: 'Ceres Air C31' },
]

type CountRow = InventoryCount & { inventory_count_lines: { count: number }[] }
const partsCounted = (c: CountRow) => c.inventory_count_lines[0]?.count ?? 0

export function InventoryCounts() {
  const navigate = useNavigate()
  const toast = useToast()
  const { identity } = useAuth()
  const canDelete = identity?.kind === 'staff' && identity.profile.role !== 'tech'
  const [counts, setCounts] = useState<CountRow[]>([])
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<CountRow | null>(null)

  async function load() {
    const { data } = await supabase
      .from('inventory_counts')
      .select('*, inventory_count_lines(count)')
      .eq('inventory_count_lines.auto_zero', false)
      .order('started_at', { ascending: false })
    setCounts((data as CountRow[]) ?? [])
  }

  async function deleteCount() {
    if (!deleting) return
    setBusy(true)
    const { error } = await supabase.rpc('delete_inventory_count', { p_count_id: deleting.id })
    setBusy(false)
    setDeleting(null)
    toast(error ? error.message : 'Count deleted')
    load()
  }

  useEffect(() => {
    load()
  }, [])

  async function startOrResume() {
    setBusy(true)
    const { data, error } = await supabase.rpc('start_inventory_count')
    setBusy(false)
    if (error) return
    navigate(`/counts/${data}`)
  }

  const statusTag = (s: InventoryCount['status']) =>
    s === 'open' ? (
      <Tag variant="outline">In progress</Tag>
    ) : s === 'completed' ? (
      <Tag variant="accent">Needs review</Tag>
    ) : s === 'cancelled' ? (
      <Tag variant="outline">Cancelled</Tag>
    ) : (
      <Tag variant="neutral">Applied</Tag>
    )

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>Inventory count</h2>
        <Button variant="primary" onClick={startOrResume} disabled={busy}>
          Start / resume count
        </Button>
      </div>
      <p className="muted" style={{ marginTop: 4 }}>
        Walk the shelf and enter what you actually have. Finishing a count shows the difference against the
        system and QuickBooks before anything changes.
      </p>

      <table className="table" style={{ marginTop: 16 }}>
        <thead>
          <tr>
            <th>Started</th>
            <th>Parts counted</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {counts.map((c) => (
            <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/counts/${c.id}`)}>
              <td>{new Date(c.started_at).toLocaleString()}</td>
              <td>{partsCounted(c)}</td>
              <td>{statusTag(c.status)}</td>
              <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                <button className="btn btn-ghost">Open</button>
                {canDelete && c.status !== 'applied' && (
                  <button
                    className="btn btn-ghost"
                    style={{ marginLeft: 12 }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setDeleting(c)
                    }}
                  >
                    Delete
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {counts.length === 0 && <div className="muted" style={{ padding: 16 }}>No counts yet.</div>}

      {deleting && (
        <Dialog
          title="Delete this count?"
          onClose={() => setDeleting(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setDeleting(null)}>
                Keep it
              </Button>
              <Button variant="primary" onClick={deleteCount} disabled={busy}>
                Delete count
              </Button>
            </>
          }
        >
          {partsCounted(deleting) > 0
            ? `The count from ${new Date(deleting.started_at).toLocaleString()} has ${partsCounted(deleting)} part${partsCounted(deleting) === 1 ? '' : 's'} counted${deleting.status === 'open' ? ' and is still in progress' : ''}. Those numbers will be gone for good. Inventory doesn't change.`
            : `Nothing was counted on the one from ${new Date(deleting.started_at).toLocaleString()}. Inventory doesn't change.`}
        </Dialog>
      )}
    </div>
  )
}

/** One part's box. Shows what's saved, even when someone else saved it, unless you're typing in it. */
function CountInput({ saved, onSave }: { saved: number | null; onSave: (value: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      className="input"
      style={{ width: 90 }}
      type="number"
      min={0}
      value={draft ?? saved ?? ''}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={async () => {
        // Just clicking through a box must not put an old number back over someone else's.
        if (draft !== null && draft !== '' && draft !== String(saved)) await onSave(draft)
        setDraft((d) => (d === draft ? null : d))
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

export function InventoryCountDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { identity } = useAuth()
  const toast = useToast()
  const role = identity?.kind === 'staff' ? identity.profile.role : null
  const isManager = role === 'owner' || role === 'sales'

  const [count, setCount] = useState<InventoryCount | null>(null)
  const [lines, setLines] = useState<InventoryCountLine[]>([])
  const [parts, setParts] = useState<PartView[]>([])
  const [profiles, setProfiles] = useState<Record<string, Profile>>({})
  const [aircraft, setAircraft] = useState('')
  const [section, setSection] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [finishOpen, setFinishOpen] = useState(false)
  const [applyOpen, setApplyOpen] = useState(false)
  const [zeroUncounted, setZeroUncounted] = useState(true)

  const linesAsked = useRef(0)
  async function load() {
    if (!id) return
    linesAsked.current++
    const [{ data: c }, { data: ls }, { data: ps }, { data: profs }] = await Promise.all([
      supabase.from('inventory_counts').select('*').eq('id', id).single(),
      supabase.from('inventory_count_lines').select('*').eq('count_id', id),
      supabase.from('parts_view').select('*').order('sku'),
      supabase.from('profiles').select('*'),
    ])
    setCount(c as InventoryCount)
    setLines((ls as InventoryCountLine[]) ?? [])
    setParts((ps as PartView[]) ?? [])
    setProfiles(Object.fromEntries(((profs as Profile[]) ?? []).map((p) => [p.id, p])))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // While a count is open, pick up what the other person enters (and when they finish or cancel it).
  const open = count?.status === 'open'
  useEffect(() => {
    if (!id || !open) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (!document.hidden) {
        const asked = ++linesAsked.current
        const [{ data: c }, { data: ls }] = await Promise.all([
          supabase.from('inventory_counts').select('*').eq('id', id).maybeSingle(),
          supabase.from('inventory_count_lines').select('*').eq('count_id', id),
        ])
        if (stopped) return
        // A save made while this was loading is newer than what came back.
        if (ls && asked === linesAsked.current) setLines(ls as InventoryCountLine[])
        if (c && (c as InventoryCount).status !== 'open') {
          load()
          return
        }
      }
      timer = setTimeout(refresh, 4000)
    }
    timer = setTimeout(refresh, 4000)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, open])

  const lineBySku = useMemo(() => Object.fromEntries(lines.map((l) => [l.sku, l])), [lines])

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

  async function saveCount(sku: string, value: string) {
    if (!id) return
    const qty = Math.floor(Number(value))
    if (!Number.isFinite(qty) || qty < 0) return
    const { error: err } = await supabase.rpc('count_line_upsert', { p_count_id: Number(id), p_sku: sku, p_qty: qty })
    if (err) {
      setError(`${sku} wasn't saved: ${err.message}`)
      return
    }
    setError('')
    const asked = ++linesAsked.current
    const { data } = await supabase.from('inventory_count_lines').select('*').eq('count_id', id)
    if (data && asked === linesAsked.current) setLines(data as InventoryCountLine[])
  }

  async function finishCount() {
    if (!id) return
    setBusy(true)
    const { error: err } = await supabase.rpc('complete_inventory_count', { p_count_id: Number(id) })
    setBusy(false)
    setFinishOpen(false)
    if (err) {
      setError(err.message)
      return
    }
    load()
  }

  async function cancelCount() {
    if (!id) return
    setBusy(true)
    const { error: err } = await supabase.rpc('cancel_inventory_count', { p_count_id: Number(id) })
    setBusy(false)
    setCancelOpen(false)
    if (err) {
      setError(err.message)
      return
    }
    toast('Count cancelled')
    navigate('/counts')
  }

  async function applyCount() {
    if (!id) return
    setBusy(true)
    const { error: err } = await supabase.rpc('apply_inventory_count', { p_count_id: Number(id), p_zero_uncounted: zeroUncounted })
    setBusy(false)
    setApplyOpen(false)
    if (err) {
      setError(err.message)
      return
    }
    toast('Counts applied to inventory')
    load()
  }

  if (!count) return null

  if (count.status === 'cancelled') {
    return (
      <div>
        <Button variant="ghost" onClick={() => navigate('/counts')}>
          ← Inventory count
        </Button>
        <div className="card elev-md" style={{ marginTop: 16, padding: 24 }}>
          <h3 style={{ margin: 0 }}>Count from {new Date(count.started_at).toLocaleDateString()}</h3>
          <p className="muted" style={{ fontSize: 13 }}>
            Cancelled {count.cancelled_at ? new Date(count.cancelled_at).toLocaleString() : ''}. Nothing was
            applied to inventory. {lines.length} part{lines.length === 1 ? '' : 's'} had been counted before
            this was cancelled.
          </p>
        </div>
      </div>
    )
  }

  if (count.status !== 'open') {
    const zeroed = lines.filter((l) => l.auto_zero)
    const counted = lines.length - zeroed.length
    const mismatched = lines.filter((l) => !l.auto_zero && l.counted_qty !== l.system_qty)
    return (
      <div>
        <Button variant="ghost" onClick={() => navigate('/counts')}>
          ← Inventory count
        </Button>
        <div className="card elev-md" style={{ marginTop: 16, padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>
              Count from {new Date(count.started_at).toLocaleDateString()}
            </h3>
            {count.status === 'completed' && isManager && (
              <Button variant="primary" onClick={() => setApplyOpen(true)} disabled={busy}>
                Apply to inventory
              </Button>
            )}
            {count.status === 'applied' && <Tag variant="neutral">Applied {new Date(count.applied_at!).toLocaleString()}</Tag>}
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            {counted} parts counted, {mismatched.length} of them don't match the system.
            {zeroed.length > 0 &&
              (count.status === 'applied'
                ? ` ${zeroed.length} more showed stock but weren't counted, so they were set to 0.`
                : ` ${zeroed.length} more show stock but weren't counted. They'll be set to 0 when this is applied.`)}
          </p>
          {error && <div style={{ color: 'var(--color-accent)', fontSize: 12 }}>{error}</div>}
          {applyOpen && (
            <Dialog
              title="Apply this count to inventory?"
              onClose={() => setApplyOpen(false)}
              actions={
                <>
                  <Button variant="secondary" onClick={() => setApplyOpen(false)}>
                    Not yet
                  </Button>
                  <Button variant="primary" onClick={applyCount} disabled={busy}>
                    Apply to inventory
                  </Button>
                </>
              }
            >
              <p style={{ marginTop: 0 }}>
                {mismatched.length} counted part{mismatched.length === 1 ? '' : 's'} will change to what was counted. This can't be undone.
              </p>
              {zeroed.length > 0 && (
                <label className="radio">
                  <input type="checkbox" checked={zeroUncounted} onChange={(e) => setZeroUncounted(e.target.checked)} />
                  <span className="dot" />
                  Set the {zeroed.length} part{zeroed.length === 1 ? '' : 's'} nobody counted to 0. Uncheck this if only part of the shop was counted.
                </label>
              )}
            </Dialog>
          )}

          <table className="table" style={{ marginTop: 12 }}>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Part</th>
                <th>System</th>
                <th>QuickBooks</th>
                <th>Counted</th>
                <th>Diff vs system</th>
                <th>Diff vs QBO</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {[...lines]
                .sort((a, b) => Math.abs(b.counted_qty - b.system_qty) - Math.abs(a.counted_qty - a.system_qty))
                .map((l) => {
                  const part = parts.find((p) => p.sku === l.sku)
                  const diffSystem = l.counted_qty - l.system_qty
                  const diffQbo = l.qbo_qty !== null ? l.counted_qty - l.qbo_qty : null
                  return (
                    <tr key={l.id}>
                      <td>{l.sku}</td>
                      <td>{part?.name ?? l.sku}</td>
                      <td>{l.system_qty}</td>
                      <td>{l.qbo_qty ?? '—'}</td>
                      <td>{l.auto_zero ? <>0 <span className="muted" style={{ fontSize: 11 }}>not counted</span></> : l.counted_qty}</td>
                      <td style={{ color: diffSystem !== 0 ? 'var(--color-accent)' : undefined, fontWeight: diffSystem !== 0 ? 700 : 400 }}>
                        {diffSystem > 0 ? `+${diffSystem}` : diffSystem}
                      </td>
                      <td style={{ color: diffQbo && diffQbo !== 0 ? 'var(--color-accent)' : undefined, fontWeight: diffQbo && diffQbo !== 0 ? 700 : 400 }}>
                        {diffQbo === null ? '—' : diffQbo > 0 ? `+${diffQbo}` : diffQbo}
                      </td>
                      <td style={{ fontSize: 12 }}>{l.counted_by ? profiles[l.counted_by]?.name ?? '' : ''}</td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 11, marginTop: 12 }}>
            {lines.some((l) => l.qbo_qty !== null)
              ? 'QuickBooks quantities shown are from the last automatic sync, not live.'
              : 'No QuickBooks quantities were synced yet when this count ran — the QBO column will stay blank until the first quantity sync.'}
          </p>
        </div>
      </div>
    )
  }

  const uncounted = parts.filter((p) => p.category !== 'Service' && p.qty_on_hand !== 0 && !lineBySku[p.sku]).length

  return (
    <div>
      <Button variant="ghost" onClick={() => navigate('/counts')}>
        ← Inventory count
      </Button>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <h2 style={{ margin: 0 }}>Counting — {lines.length} of {parts.length} done</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" onClick={() => setCancelOpen(true)} disabled={busy}>
            Cancel count
          </Button>
          <Button variant="primary" onClick={() => setFinishOpen(true)} disabled={busy}>
            Finish count
          </Button>
        </div>
      </div>

      {finishOpen && (
        <Dialog
          title="Finish this count?"
          onClose={() => setFinishOpen(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setFinishOpen(false)}>
                Keep counting
              </Button>
              <Button variant="primary" onClick={finishCount} disabled={busy}>
                Finish count
              </Button>
            </>
          }
        >
          This ends it for everyone counting, and it can't be reopened.{' '}
          {uncounted > 0
            ? `Parts showing stock that nobody has counted: ${uncounted}. Those will go to 0 when the count is approved.`
            : 'Every part that shows stock has been counted.'}
        </Dialog>
      )}

      {cancelOpen && (
        <Dialog
          title="Cancel this count?"
          onClose={() => setCancelOpen(false)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setCancelOpen(false)}>
                Keep counting
              </Button>
              <Button variant="primary" onClick={cancelCount} disabled={busy}>
                Cancel count
              </Button>
            </>
          }
        >
          {lines.length > 0
            ? `${lines.length} part${lines.length === 1 ? '' : 's'} already counted will be discarded. Nothing has been applied to inventory, so this is safe.`
            : 'Nothing has been counted yet, so this is safe.'}
        </Dialog>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
        <Select value={aircraft} onChange={(e) => { setAircraft(e.target.value); setSection('') }}>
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

      {error && <div style={{ color: 'var(--color-accent)', fontSize: 12, marginTop: 8 }}>{error}</div>}

      <table className="table" style={{ marginTop: 12 }}>
        <thead>
          <tr>
            <th>SKU</th>
            <th>Part</th>
            <th>System qty</th>
            <th>Counted</th>
          </tr>
        </thead>
        <tbody>
          {scopedParts.map((p) => {
            const line = lineBySku[p.sku]
            return (
              <tr key={p.sku}>
                <td>{p.sku}</td>
                <td>{p.name}</td>
                <td>{p.qty_on_hand}</td>
                <td>
                  <CountInput saved={line ? line.counted_qty : null} onSave={(v) => saveCount(p.sku, v)} />
                  {line && (
                    <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--color-accent)' }}>
                      saved{line.counted_by && profiles[line.counted_by] ? ` by ${profiles[line.counted_by].name}` : ''}
                    </span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
