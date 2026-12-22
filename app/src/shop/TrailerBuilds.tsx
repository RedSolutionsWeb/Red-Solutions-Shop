import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { useToast } from '../ui/Toast'
import type { PartView, TrailerBuild, TrailerModel, TrailerPart } from '../lib/types'
import { money } from '../lib/money'
import { searchParts } from '../lib/partSearch'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Field, Input, Select, Textarea } from '../ui/Field'

export function TrailerBuilds() {
  const { identity } = useAuth()
  const isManager = identity?.kind === 'staff' && ['owner', 'sales'].includes(identity.profile.role)
  const toast = useToast()
  const [models, setModels] = useState<TrailerModel[]>([])
  const [parts, setParts] = useState<PartView[]>([])
  const [builds, setBuilds] = useState<TrailerBuild[]>([])
  const [modelId, setModelId] = useState<number | null>(null)
  const [lines, setLines] = useState<TrailerPart[]>([])
  const [addText, setAddText] = useState('')
  const [vin, setVin] = useState('')
  const [notes, setNotes] = useState('')
  const [otherCost, setOtherCost] = useState('')
  const [setup, setSetup] = useState({ description: '', extra: '', labor: '' })
  const [confirming, setConfirming] = useState(false)
  const [undoing, setUndoing] = useState<TrailerBuild | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const [m, p, b] = await Promise.all([
      supabase.from('trailer_models_view').select('*').order('id'),
      supabase.from('parts_view').select('*'),
      supabase.from('trailer_builds_view').select('*').order('built_at', { ascending: false }).limit(30),
    ])
    setModels((m.data as TrailerModel[]) ?? [])
    setParts((p.data as PartView[]) ?? [])
    setBuilds((b.data as TrailerBuild[]) ?? [])
  }
  useEffect(() => {
    load()
  }, [])

  const model = models.find((m) => m.id === modelId) ?? null
  const partBySku = useMemo(() => new Map(parts.map((p) => [p.sku, p])), [parts])
  const costOf = (sku: string) => Number(partBySku.get(sku)?.cost ?? 0)
  const short = lines.filter((l) => (partBySku.get(l.sku)?.qty_on_hand ?? 0) < l.qty)
  const noCost = lines.filter((l) => !costOf(l.sku))
  const extras = Number(model?.extra_cost ?? 0) + Number(model?.labor_cost ?? 0)
  const total = lines.reduce((s, l) => s + l.qty * costOf(l.sku), 0) + extras + (Number(otherCost) || 0)

  function pick(id: number | null) {
    const m = models.find((x) => x.id === id) ?? null
    setModelId(id)
    setLines(m ? m.lines.map((l) => ({ ...l })) : [])
    setSetup({ description: m?.description ?? '', extra: String(m?.extra_cost ?? ''), labor: String(m?.labor_cost ?? '') })
    setVin('')
    setNotes('')
    setOtherCost('')
    setError('')
  }

  function addPart() {
    setError('')
    const raw = addText.split('—')[0].trim().toLowerCase()
    const part = parts.find((p) => p.sku.toLowerCase() === raw)
    if (!part || part.sku === model?.sku) return setError('Pick a part from the list.')
    if (lines.some((l) => l.sku === part.sku)) return setError('That part is already on the trailer. Change its quantity instead.')
    setLines([...lines, { sku: part.sku, name: part.name, qty: 1 }])
    setAddText('')
  }

  async function saveSetup() {
    if (!model) return
    setBusy(true)
    setError('')
    const saved = await supabase
      .from('trailer_models')
      .update({ description: setup.description.trim(), extra_cost: Number(setup.extra) || 0, labor_cost: Number(setup.labor) || 0 })
      .eq('id', model.id)
    const kept = saved.error ?? (await supabase.from('trailer_model_lines').upsert(lines.map((l, i) => ({ model_id: model.id, sku: l.sku, qty: l.qty, sort: i + 1 })))).error
    const gone = model.lines.filter((l) => !lines.some((x) => x.sku === l.sku)).map((l) => l.sku)
    const removed = kept ?? (gone.length ? (await supabase.from('trailer_model_lines').delete().eq('model_id', model.id).in('sku', gone)).error : null)
    setBusy(false)
    if (removed) return setError(removed.message)
    toast('Saved as the usual setup')
    load()
  }

  async function build() {
    if (!model) return
    setBusy(true)
    setError('')
    const { error } = await supabase.rpc('build_trailer', {
      p_model_id: model.id,
      p_lines: lines.map((l) => ({ sku: l.sku, qty: l.qty })),
      p_vin: vin || null,
      p_notes: notes || null,
      p_other_cost: Number(otherCost) || 0,
    })
    setBusy(false)
    setConfirming(false)
    if (error) return setError(error.message)
    toast(`${model.name} is built and in stock`)
    pick(null)
    load()
  }

  async function undo() {
    if (!undoing) return
    const { error } = await supabase.rpc('undo_trailer_build', { p_build_id: undoing.id })
    setUndoing(null)
    if (error) return toast(error.message)
    toast('Build undone. The parts are back in stock.')
    load()
  }

  return (
    <div>
      <h2 style={{ margin: 0 }}>Trailer builds</h2>
      <p className="muted">Building takes the parts out of stock and adds one finished trailer. Quotes and invoices show only the finished trailer and its one price.</p>
      <div style={{ maxWidth: 560 }}>
        <Field label="Which trailer are you building?">
          <Select value={modelId ?? ''} onChange={(e) => pick(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Pick a trailer…</option>
            {models.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.qty_on_hand} in stock)</option>)}
          </Select>
        </Field>
      </div>
      {error && <p style={{ color: 'var(--color-accent)' }}>{error}</p>}

      {model && (
        <>
          <h3 style={{ marginTop: 24 }}>What goes on it</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Part</th>
                <th style={{ width: 90 }}>Qty</th>
                <th>In stock</th>
                {isManager && <th>Cost</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const onHand = partBySku.get(l.sku)?.qty_on_hand ?? 0
                return (
                  <tr key={l.sku}>
                    <td>{l.name}<div className="muted" style={{ fontSize: 12 }}>{l.sku}</div></td>
                    <td><Input type="number" min="1" aria-label={`Quantity of ${l.name}`} value={l.qty} onChange={(e) => setLines(lines.map((x) => (x.sku === l.sku ? { ...x, qty: Math.max(1, Math.floor(Number(e.target.value)) || 1) } : x)))} /></td>
                    <td style={onHand < l.qty ? { color: 'var(--color-accent)', fontWeight: 700 } : undefined}>{onHand}</td>
                    {isManager && <td>{costOf(l.sku) ? money(l.qty * costOf(l.sku)) : <span className="muted">no cost yet</span>}</td>}
                    <td><button className="btn btn-ghost" title={`Remove ${l.name}`} onClick={() => setLines(lines.filter((x) => x.sku !== l.sku))}>✕</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'end', maxWidth: 560, marginTop: 8 }}>
            <Field label="Add or swap a part (another tank, pump, generator…)">
              <Input list="trailer-parts" value={addText} placeholder="Search part number or name…" onChange={(e) => setAddText(e.target.value)} />
              <datalist id="trailer-parts">{searchParts(parts, addText).map((p) => <option key={p.sku} value={`${p.sku} — ${p.name}`} />)}</datalist>
            </Field>
            <Button onClick={addPart}>Add part</Button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 16 }}>
            <Field label="VIN (optional)"><Input value={vin} onChange={(e) => setVin(e.target.value)} /></Field>
            <Field label="Notes (optional)"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            {isManager && <Field label="Your cost for electrical or extras on this one"><Input type="number" min="0" value={otherCost} onChange={(e) => setOtherCost(e.target.value)} /></Field>}
          </div>

          {isManager && (
            <div className="card" style={{ marginTop: 16 }}>
              <div style={{ fontSize: 20, fontWeight: 800 }}>Cost to build: {money(total)}</div>
              {extras > 0 && <div className="muted">Includes {money(extras)} for hose, fittings, lights and labor</div>}
              {noCost.length > 0 && <div style={{ color: 'var(--color-accent)' }}>Too low: no cost entered yet for {noCost.map((l) => l.name).join(', ')}.</div>}
            </div>
          )}
          <div style={{ marginTop: 16 }}>
            <Button variant="primary" disabled={busy || !lines.length} onClick={() => setConfirming(true)}>Build this trailer</Button>
          </div>

          {isManager && (
            <details style={{ marginTop: 24 }}>
              <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Change the usual setup for this trailer</summary>
              <div style={{ display: 'grid', gap: 12, marginTop: 12, maxWidth: 720 }}>
                <Field label="Description the customer sees on quotes"><Textarea rows={4} value={setup.description} onChange={(e) => setSetup({ ...setup, description: e.target.value })} /></Field>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label="Hose, fittings and lights, your cost"><Input type="number" min="0" value={setup.extra} onChange={(e) => setSetup({ ...setup, extra: e.target.value })} /></Field>
                  <Field label="Labor, your cost"><Input type="number" min="0" value={setup.labor} onChange={(e) => setSetup({ ...setup, labor: e.target.value })} /></Field>
                </div>
                <div><Button disabled={busy || !lines.length} onClick={saveSetup}>Save this parts list, description and costs as the usual setup</Button></div>
              </div>
            </details>
          )}
        </>
      )}

      <h3 style={{ marginTop: 32 }}>Built trailers</h3>
      {builds.length === 0 && <p className="muted">None yet.</p>}
      {builds.length > 0 && (
        <table className="table">
          <thead><tr><th>Built</th><th>Trailer</th><th>VIN / notes</th><th>By</th>{isManager && <th>Cost</th>}<th /></tr></thead>
          <tbody>
            {builds.map((b) => (
              <tr key={b.id} style={b.undone_at ? { opacity: 0.5 } : undefined}>
                <td>{new Date(b.built_at).toLocaleDateString()}</td>
                <td>{b.name}<div className="muted" style={{ fontSize: 12 }}>{b.lines.map((l) => `${l.qty} × ${l.name}`).join(', ')}</div></td>
                <td>{[b.vin, b.notes].filter(Boolean).join(' · ')}</td>
                <td>{b.built_by_name}</td>
                {isManager && <td>{money(b.unit_cost ?? 0)}</td>}
                <td>{b.undone_at ? 'Undone' : isManager && <button className="btn btn-ghost" onClick={() => setUndoing(b)}>Undo</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {confirming && model && (
        <Dialog title="Build this trailer?" onClose={() => setConfirming(false)}
          actions={<><Button onClick={() => setConfirming(false)}>Cancel</Button><Button variant="primary" disabled={busy} onClick={build}>Build it</Button></>}>
          <p style={{ marginTop: 0 }}>{lines.length} parts come out of stock and 1 {model.name} goes in.</p>
          {short.length > 0 && <p style={{ color: 'var(--color-accent)', marginBottom: 0 }}>The shop shows too few of: {short.map((l) => l.name).join(', ')}. Those counts will go below zero.</p>}
        </Dialog>
      )}
      {undoing && (
        <Dialog title="Undo this build?" onClose={() => setUndoing(null)}
          actions={<><Button onClick={() => setUndoing(null)}>Keep it</Button><Button variant="primary" onClick={undo}>Undo build</Button></>}>
          <p style={{ margin: 0 }}>The finished trailer comes out of stock and its parts go back in.</p>
        </Dialog>
      )}
    </div>
  )
}
