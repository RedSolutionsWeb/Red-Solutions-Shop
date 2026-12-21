// The customer-facing quote sheet: letter pages in the Red Solutions look
// (black / red / white, Teko + Figtree), printed or saved as PDF from the browser.
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Customer, Profile, Quote, QuoteLine, QuoteSettings } from '../lib/types'
import { money } from '../lib/money'
import logo from '../assets/logo.png'

const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700&family=Teko:wght@500;600;700&display=swap'

const CSS = `
.qs { --red:#e30e0e; --ink:#111; --soft:#6b6b6b; --rule:#d9d9d9; background:#e9e9e9; min-height:100vh; padding:24px 0 48px;
  font-family:Figtree, system-ui, sans-serif; color:var(--ink); color-scheme:light; }
.qs-bar { max-width:8.5in; margin:0 auto 16px; display:flex; gap:8px; justify-content:space-between; align-items:center; padding:0 8px; }
.qs-page { width:8.5in; min-height:11in; margin:0 auto 24px; background:#fff; padding:0.55in 0.6in 0.5in; box-shadow:0 2px 14px rgba(0,0,0,.15);
  display:flex; flex-direction:column; position:relative; }
.qs h1, .qs h2, .qs .tk { font-family:Teko, Figtree, sans-serif; font-weight:600; letter-spacing:.01em; line-height:.95; margin:0; }
.qs-top { display:flex; justify-content:space-between; align-items:flex-start; padding-bottom:14px; border-bottom:4px solid var(--red); }
.qs-top img { height:62px; }
.qs-word { font-family:Teko, sans-serif; font-size:56px; font-weight:700; line-height:.8; text-align:right; }
.qs-meta { font-size:12px; text-align:right; color:var(--soft); margin-top:6px; line-height:1.5; }
.qs-meta b { color:var(--ink); }
.qs-who { display:flex; gap:48px; margin:18px 0 6px; font-size:13px; line-height:1.45; }
.qs-label { font-size:10.5px; letter-spacing:.12em; text-transform:uppercase; color:var(--red); font-weight:700; margin-bottom:2px; }
.qs-title { font-size:46px; margin:14px 0 12px !important; }
.qs-hero { display:grid; gap:10px; margin-bottom:16px; }
.qs-hero img { width:100%; height:2.55in; object-fit:cover; display:block; background:#f2f2f2; }
.qs-hero.n2 { grid-template-columns:1.4fr 1fr; } .qs-hero.n3 { grid-template-columns:1.4fr 1fr 1fr; }
.qs-sum { width:100%; border-collapse:collapse; font-size:14px; }
.qs-sum td { padding:7px 0; border-bottom:1px solid var(--rule); }
.qs-sum td:last-child, .qs-lines td.num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
.qs-sub td { border-bottom:0; color:var(--soft); padding:4px 0; }
.qs-total { background:var(--red); color:#fff; display:flex; justify-content:space-between; align-items:baseline; padding:10px 14px; margin-top:8px; }
.qs-total .tk { font-size:30px; }
.qs-fin { background:var(--ink); color:#fff; display:flex; justify-content:space-between; align-items:baseline; padding:8px 14px; font-size:13px; }
.qs-fin b { font-family:Teko, sans-serif; font-size:22px; font-weight:600; }
.qs-note { font-size:13px; margin-top:12px; line-height:1.5; white-space:pre-wrap; }
.qs-foot { margin-top:auto; padding-top:14px; display:flex; justify-content:space-between; font-size:10.5px; color:var(--soft); border-top:1px solid var(--rule); }
.qs-sec { margin-top:18px; break-inside:avoid; }
.qs-sec h2 { font-size:30px; padding-bottom:4px; border-bottom:2px solid var(--ink); }
.qs-lines { width:100%; border-collapse:collapse; font-size:13px; }
.qs-lines td { padding:9px 0; border-bottom:1px solid var(--rule); vertical-align:top; }
.qs-lines td.ph { width:1.15in; padding-right:12px; } .qs-lines td.ph img { width:1.05in; height:.8in; object-fit:cover; display:block; }
.qs-lines .d { color:var(--soft); font-size:12px; margin-top:2px; line-height:1.4; }
.qs-lines .q { color:var(--soft); width:1.3in; text-align:right; padding-right:14px; white-space:nowrap; }
.qs-secsub { background:var(--ink); color:#fff; display:flex; justify-content:space-between; padding:6px 12px; font-size:13px; font-weight:600; }
.qs-inc { display:grid; grid-template-columns:1fr 1fr; gap:14px 28px; margin:10px 0 6px; font-size:13px; line-height:1.45; }
.qs-inc .tk { font-size:22px; color:var(--red); }
.qs-terms { font-size:12px; color:var(--soft); line-height:1.5; }
.qs-sign { display:grid; grid-template-columns:1.4fr 1fr; gap:26px 30px; margin-top:22px; font-size:12px; }
.qs-sign div { border-top:1.5px solid var(--ink); padding-top:4px; color:var(--soft); }
@media print {
  @page { size: letter; margin: 0; }
  .qs { background:#fff; padding:0; } .qs-bar { display:none; }
  .qs-page { box-shadow:none; margin:0; min-height:11in; break-after:page; }
  .qs-page:last-child { break-after:auto; }
}
`

interface Data { q: Quote; lines: QuoteLine[]; customer: Customer | null; settings: QuoteSettings; photos: Record<string, string>; preparer: Profile | null; taxRate: number }

export function QuoteSheet() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [d, setD] = useState<Data | null>(null)
  const [printHint, setPrintHint] = useState(false)

  useEffect(() => {
    if (!document.querySelector(`link[href="${FONT_HREF}"]`)) {
      const l = document.createElement('link')
      l.rel = 'stylesheet'
      l.href = FONT_HREF
      document.head.appendChild(l)
    }
    ;(async () => {
      const { data: q } = await supabase.from('quotes').select('*').eq('id', id).maybeSingle()
      if (!q) return
      const quote = q as Quote
      const [lr, cr, sr, pr, ss] = await Promise.all([
        supabase.from('quote_lines').select('*').eq('quote_id', id).order('sort').order('id'),
        quote.customer_id ? supabase.from('customers').select('*').eq('id', quote.customer_id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from('quote_settings').select('*').maybeSingle(),
        quote.prepared_by ? supabase.from('profiles').select('*').eq('id', quote.prepared_by).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from('shop_settings').select('tax_rate').maybeSingle(),
      ])
      const lines = (lr.data as QuoteLine[]) ?? []
      const skus = lines.filter((l) => l.sku).map((l) => l.sku as string)
      const ph = skus.length ? await supabase.from('part_photos').select('sku,image').in('sku', skus) : { data: [] }
      setD({
        q: quote,
        lines,
        customer: (cr.data as Customer) ?? null,
        settings: sr.data as QuoteSettings,
        photos: Object.fromEntries(((ph.data as { sku: string; image: string }[]) ?? []).map((p) => [p.sku, p.image])),
        preparer: (pr.data as Profile) ?? null,
        taxRate: Number((ss.data as { tax_rate: number } | null)?.tax_rate ?? 0.055),
      })
    })()
  }, [id])

  if (!d) return <div style={{ padding: 40 }}>Loading quote…</div>
  const { q, lines, customer, settings, photos, preparer } = d
  const photoOf = (l: QuoteLine) => l.image ?? (l.sku ? photos[l.sku] : undefined)
  const amt = (l: QuoteLine) => Math.round(l.qty * l.unit_price * 100) / 100
  const subtotal = lines.reduce((s, l) => s + amt(l), 0)
  const exempt = q.tax_exempt || !!(customer as (Customer & { tax_exempt?: boolean }) | null)?.tax_exempt
  const tax = exempt ? 0 : Math.round(subtotal * d.taxRate * 100) / 100
  const total = subtotal + tax
  const downPct = q.down_pct ?? settings.down_pct
  const down = Math.round(total * (downPct / 100) * 100) / 100
  const sections = [...new Set(lines.map((l) => l.section ?? ''))]
  const named = sections.some(Boolean)
  const hero = [...new Map(lines.filter(photoOf).map((l) => [photoOf(l), l])).values()].slice(0, 3)
  const included = settings.included_text.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => {
    const i = s.indexOf(':')
    return i > 0 ? { h: s.slice(0, i), t: s.slice(i + 1).trim() } : { h: '', t: s }
  })
  const fmtDate = (s: string | null) => (s ? new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '—')
  const foot = (n: string) => (
    <div className="qs-foot">
      <span>{settings.contact_line}</span>
      <span>Quote {q.id} · {n}</span>
    </div>
  )

  return (
    <div className="qs">
      <style>{CSS}</style>
      <div className="qs-bar">
        <button className="btn btn-secondary" onClick={() => navigate(`/quotes/${q.id}`)}>← Back to the quote</button>
        <span style={{ fontSize: 13, color: '#555' }}>
          {printHint ? "If no print window opened, use your browser's Print (Ctrl/⌘ + P) and choose Save as PDF." : 'Letter size. Print it or save it as a PDF to send.'}
        </span>
        <button className="btn btn-primary" onClick={() => { setPrintHint(true); try { window.print() } catch { /* blocked */ } }}>Print / save as PDF</button>
      </div>

      {/* page 1 — summary */}
      <section className="qs-page">
        <div className="qs-top">
          <img src={logo} alt="Red Solutions" />
          <div>
            <div className="qs-word">QUOTE</div>
            <div className="qs-meta">
              No. <b>{q.id}</b> · {fmtDate(q.date)}<br />
              Good through <b>{fmtDate(q.valid_until)}</b>
            </div>
          </div>
        </div>
        <div className="qs-who">
          <div>
            <div className="qs-label">Prepared for</div>
            <b>{customer?.name ?? '—'}</b>
            {customer?.contact && <div>{customer.contact}</div>}
            {customer?.phone && <div>{customer.phone}</div>}
            {customer?.email && <div>{customer.email}</div>}
          </div>
          <div>
            <div className="qs-label">Prepared by</div>
            <b>{preparer?.name ?? 'Red Solutions'}</b>
            {preparer?.email && <div>{preparer.email}</div>}
          </div>
          {q.kind === 'repair' && q.ticket_id && (
            <div>
              <div className="qs-label">Repair</div>
              <b>Ticket {q.ticket_id}</b>
            </div>
          )}
        </div>
        <h1 className="qs-title">{q.title || (q.kind === 'repair' ? 'Repair estimate' : 'Your quote')}</h1>
        {hero.length > 0 && (
          <div className={`qs-hero n${hero.length}`}>
            {hero.map((l) => <img key={l.id} src={photoOf(l)} alt={l.description} />)}
          </div>
        )}
        <div className="qs-label" style={{ marginTop: 4 }}>Investment summary</div>
        <table className="qs-sum">
          <tbody>
            {(named ? sections : ['']).map((s) => {
              const ls = named ? lines.filter((l) => (l.section ?? '') === s) : lines
              return named ? (
                <tr key={s || '_'}><td>{s || 'Other items'}</td><td>{money(ls.reduce((a, l) => a + amt(l), 0))}</td></tr>
              ) : (
                ls.map((l) => <tr key={l.id}><td>{l.description}{l.qty !== 1 ? ` × ${l.qty}` : ''}</td><td>{money(amt(l))}</td></tr>)
              )
            })}
            <tr className="qs-sub"><td>Subtotal</td><td>{money(subtotal)}</td></tr>
            <tr className="qs-sub"><td>{exempt ? 'Sales tax (exempt)' : `Sales tax (${(d.taxRate * 100).toFixed(1)}%)`}</td><td>{money(tax)}</td></tr>
          </tbody>
        </table>
        <div className="qs-total"><span className="tk" style={{ fontSize: 22 }}>TOTAL</span><span className="tk">{money(total)}</span></div>
        {q.show_financing && (
          <div className="qs-fin">
            <span>Financing example: {downPct}% down, balance financed</span>
            <span>{money(down)} down · <b>{money(total - down)}</b> financed</span>
          </div>
        )}
        {q.notes && <div className="qs-note">{q.notes}</div>}
        {foot('page 1')}
      </section>

      {/* detail pages — every line, grouped by section */}
      <section className="qs-page">
        <div className="qs-label">What's in this quote</div>
        {sections.map((s) => {
          const ls = lines.filter((l) => (l.section ?? '') === s)
          return (
            <div className="qs-sec" key={s || '_'}>
              {named && <h2>{s || 'Other items'}</h2>}
              <table className="qs-lines">
                <tbody>
                  {ls.map((l) => (
                    <tr key={l.id}>
                      <td className="ph">{photoOf(l) ? <img src={photoOf(l)} alt="" /> : null}</td>
                      <td>
                        <b>{l.description}</b>
                        {l.details && <div className="d">{l.details}</div>}
                        {l.kind === 'part' && l.sku && <div className="d">Part {l.sku}</div>}
                      </td>
                      <td className="q">{l.kind === 'labor' ? `${l.qty} hr × ${money(l.unit_price)}` : l.unit_price === 0 ? l.qty : `${l.qty} × ${money(l.unit_price)}`}</td>
                      <td className="num"><b>{l.unit_price === 0 ? 'Included' : money(amt(l))}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {named && <div className="qs-secsub"><span>{s || 'Other items'}</span><span>{money(ls.reduce((a, l) => a + amt(l), 0))}</span></div>}
            </div>
          )
        })}
        {foot('details')}
      </section>

      {/* last page — support, terms, acceptance */}
      <section className="qs-page">
        {q.kind === 'sale' && included.length > 0 && (
          <>
            <h2 style={{ fontSize: 34 }}>What comes with every setup</h2>
            <div className="qs-inc">
              {included.map((x, i) => (
                <div key={i}>{x.h && <div className="tk">{x.h}</div>}{x.t}</div>
              ))}
            </div>
          </>
        )}
        <div className="qs-label" style={{ marginTop: 18 }}>Terms (example)</div>
        <div className="qs-terms">{settings.terms_text}</div>
        <h2 style={{ fontSize: 34, marginTop: 26 }}>Acceptance</h2>
        <div style={{ fontSize: 14, fontWeight: 700, marginTop: 6 }}>
          Total {money(total)}{exempt ? '' : ' including tax'}{q.show_financing ? ` · ${downPct}% down ${money(down)}` : ''}
        </div>
        <div className="qs-sign">
          <div>Customer signature</div><div>Date</div>
          <div>Printed name</div><div>Title</div>
          <div>Red Solutions</div><div>Date</div>
        </div>
        {foot('acceptance')}
      </section>
    </div>
  )
}
