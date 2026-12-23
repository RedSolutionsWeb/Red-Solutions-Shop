import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { money } from '../lib/money'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { useReload } from './ReloadContext'

const RAPTOR_SITE = 'https://support.raptordynamic.com'

interface Diff {
  sku: string
  name: string
  price: number
  qty_on_hand: number
  raptor_name: string | null
  raptor_price: number
  path: string | null
  checked_at: string
}

interface Unread {
  sku: string
  status: 'not_found' | 'no_price' | 'error'
  note: string | null
  parts: { name: string; is_active: boolean } | null
}

const WHY: Record<Unread['status'], string> = {
  not_found: 'Not on Raptor’s site under this number',
  no_price: 'On Raptor’s site, but no price shown',
  error: 'Page didn’t load; it will be tried again',
}

export function PriceCheck() {
  const toast = useToast()
  const { bump } = useReload()
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [diffs, setDiffs] = useState<Diff[] | null>(null)
  const [unread, setUnread] = useState<Unread[]>([])
  const [checked, setChecked] = useState(0)
  const [last, setLast] = useState<string | null>(null)
  const [paused, setPaused] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function load() {
    const [d, u, c, s] = await Promise.all([
      supabase.from('raptor_price_diffs').select('*').order('sku'),
      supabase.from('raptor_prices').select('sku, status, note, parts(name, is_active)').neq('status', 'ok').order('sku'),
      supabase.from('raptor_prices').select('checked_at', { count: 'exact' }).order('checked_at', { ascending: false }).limit(1),
      supabase.from('raptor_check_state').select('paused_until, note').maybeSingle(),
    ])
    const failed = d.error ?? u.error ?? c.error ?? s.error
    setError(failed ? failed.message : '')
    setDiffs((d.data as Diff[]) ?? [])
    setUnread(((u.data as unknown as Unread[]) ?? []).filter((r) => r.parts?.is_active))
    setChecked(c.count ?? 0)
    setLast((c.data?.[0]?.checked_at as string) ?? null)
    setPaused(s.data?.paused_until && new Date(s.data.paused_until) > new Date() ? (s.data.note ?? 'The check is paused') : null)
  }

  useEffect(() => {
    supabase.rpc('can_use_raptor_prices').then(({ data }) => {
      setAllowed(data === true)
      if (data === true) load()
    })
  }, [])

  async function decide(d: Diff, accept: boolean) {
    setBusy(d.sku)
    const { error: e } = await supabase.rpc('raptor_decide', { p_sku: d.sku, p_raptor_price: d.raptor_price, p_accept: accept })
    setBusy(null)
    toast(e ? e.message : accept ? `${d.sku} is now ${money(d.raptor_price)}` : `Kept ${money(d.price)} on ${d.sku}`)
    await load()
    bump()
  }

  if (allowed === false) return <Navigate to="/" replace />
  if (!diffs) return null

  return (
    <div>
      <h2 style={{ margin: 0 }}>Raptor prices</h2>
      <p className="muted" style={{ marginTop: 4 }}>
        {last
          ? `${checked} parts checked, most recently ${new Date(last).toLocaleString()}. Runs every Sunday night.`
          : 'Nothing checked yet. Runs every Sunday night.'}{' '}
        A price only changes when someone updates it here.
      </p>
      {error && <p style={{ color: 'var(--color-accent)' }}>{error}</p>}
      {paused && (
        <p role="alert" style={{ border: '2px solid var(--color-accent)', padding: '10px 14px' }}>
          Check paused: {paused}
        </p>
      )}

      {diffs.length === 0 ? (
        last && <p>Every price we could read matches Raptor.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Part</th>
              <th>Name</th>
              <th>In stock</th>
              <th>Our price</th>
              <th>Raptor</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {diffs.map((d) => (
              <tr key={d.sku}>
                <td>
                  {d.path ? (
                    <a href={RAPTOR_SITE + d.path} target="_blank" rel="noopener noreferrer">
                      {d.sku}
                    </a>
                  ) : (
                    d.sku
                  )}
                </td>
                <td>
                  {d.name}
                  {d.raptor_name && d.raptor_name.toLowerCase() !== d.name.toLowerCase() && (
                    <div className="muted" style={{ fontSize: 11 }}>
                      Raptor: {d.raptor_name}
                    </div>
                  )}
                </td>
                <td>{d.qty_on_hand}</td>
                <td>{money(d.price)}</td>
                <td>
                  <strong>{money(d.raptor_price)}</strong>
                </td>
                <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <Button variant="primary" disabled={busy !== null} onClick={() => decide(d, true)}>
                    Update
                  </Button>{' '}
                  <Button variant="ghost" disabled={busy !== null} onClick={() => decide(d, false)}>
                    Keep ours
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {unread.length > 0 && (
        <details style={{ marginTop: 24 }}>
          <summary>{unread.length} parts with no Raptor price</summary>
          <table className="table">
            <tbody>
              {unread.map((u) => (
                <tr key={u.sku}>
                  <td>{u.sku}</td>
                  <td>{u.parts?.name}</td>
                  <td className="muted" title={u.note ?? undefined}>
                    {WHY[u.status]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  )
}
