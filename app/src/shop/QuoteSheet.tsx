// The customer-facing quote sheet: one letter page (long quotes run onto a second) in the Red Solutions look
// (black / red / white, Teko + Figtree), printed or saved as PDF from the browser.
import { Fragment, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { Customer, Profile, Quote, QuoteLine, QuoteSettings } from '../lib/types'
import { money } from '../lib/money'
import { billToLines, shipToLines } from '../lib/address'
import logo from '../assets/logo.png'

const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700&family=Teko:wght@500;600;700&display=swap'

const CSS = `
.qs { --red:#e30e0e; --ink:#111; --soft:#6b6b6b; --rule:#d9d9d9; background:#e9e9e9; min-height:100vh; padding:24px 0 48px;
  font-family:Figtree, system-ui, sans-serif; color:var(--ink); color-scheme:light; }
.qs-bar { max-width:8.5in; margin:0 auto 16px; display:flex; gap:8px; justify-content:space-between; align-items:center; padding:0 8px; }
.qs-page { width:8.5in; min-height:11in; margin:0 auto 24px; background:#fff; padding:0.45in 0.55in 0.4in; box-shadow:0 2px 14px rgba(0,0,0,.15);
  display:flex; flex-direction:column; }
.qs h1, .qs .tk { font-family:Teko, Figtree, sans-serif; font-weight:600; letter-spacing:.01em; line-height:.95; margin:0; }
.qs-top { display:flex; justify-content:space-between; align-items:flex-start; padding-bottom:8px; border-bottom:3px solid var(--red); }
.qs-top img { height:46px; }
.qs-word { font-family:Teko, sans-serif; font-size:36px; font-weight:700; line-height:.8; text-align:right; }
.qs-meta { font-size:11px; text-align:right; color:var(--soft); margin-top:4px; line-height:1.4; }
.qs-meta b { color:var(--ink); }
.qs-who { display:flex; gap:40px; margin:10px 0 2px; font-size:11.5px; line-height:1.35; }
.qs-label { font-size:9.5px; letter-spacing:.12em; text-transform:uppercase; color:var(--red); font-weight:700; margin-bottom:2px; }
.qs-title { font-size:28px; margin:8px 0 4px !important; }
.qs-lines { width:100%; border-collapse:collapse; font-size:11.5px; }
.qs-lines tr { break-inside:avoid; }
.qs-lines td { padding:3px 0; border-bottom:1px solid var(--rule); vertical-align:top; }
.qs-lines td.num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
.qs-lines td.ph { width:.6in; padding-right:8px; } .qs-lines td.ph img { width:.52in; height:.4in; object-fit:cover; display:block; }
.qs-lines .d { color:var(--soft); font-size:10.5px; line-height:1.35; }
.qs-lines .pn { color:var(--soft); font-size:10.5px; font-weight:400; }
.qs-lines .q { color:var(--soft); width:1.3in; text-align:right; padding-right:14px; white-space:nowrap; }
.qs-lines tr.sec { break-after:avoid; }
.qs-lines tr.sec td { padding:8px 0 3px; border-bottom:1.5px solid var(--ink); font-weight:700; font-size:12.5px; }
.qs-after { display:flex; justify-content:space-between; gap:24px; break-inside:avoid; margin-top:6px; }
.qs-sums { flex:0 0 3.1in; font-size:11.5px; }
.qs-sums > div { display:flex; justify-content:space-between; padding:2px 10px; color:var(--soft); }
.qs-sums > .qs-total { background:var(--red); color:#fff; align-items:baseline; padding:6px 10px 3px; margin-top:4px; }
.qs-total .tk { font-size:22px; }
.qs-sums > .qs-fin { background:var(--ink); color:#fff; padding:4px 10px; font-size:10.5px; }
.qs-note { font-size:11.5px; padding-top:2px; line-height:1.4; white-space:pre-wrap; }
.qs-end { break-inside:avoid; margin-top:auto; padding-top:10px; }
.qs-inc { display:grid; grid-template-columns:1fr 1fr; gap:3px 22px; margin-bottom:8px; font-size:10.5px; line-height:1.35; }
.qs-terms { font-size:9.5px; color:var(--soft); line-height:1.4; }
.qs-sign { display:grid; grid-template-columns:1.6fr 1.6fr 1fr; gap:26px; margin-top:32px; font-size:10px; }
.qs-sign div { border-top:1.2px solid var(--ink); padding-top:3px; color:var(--soft); }
.qs-foot { margin-top:8px; padding-top:5px; display:flex; justify-content:space-between; font-size:9.5px; color:var(--soft); border-top:1px solid var(--rule); }
@media print {
  @page { size: letter; margin: 0.4in 0.5in; }
  .qs { background:#fff; padding:0; min-height:0; } .qs-bar { display:none; }
  .qs-page { box-shadow:none; margin:0; padding:0; width:auto; min-height:10.1in; }
  .qs * { print-color-adjust:exact; -webkit-print-color-adjust:exact; }
}
`

interface Data { q: Quote; lines: QuoteLine[]; customer: Customer | null; settings: QuoteSettings; photos: Record<string, string>; typedPriceSkus: string[]; preparer: Profile | null; taxRate: number }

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
      const tp = skus.length ? await supabase.from('parts').select('sku').in('sku', skus).eq('price_per_sale', true) : { data: [] }
      setD({
        q: quote,
        lines,
        customer: (cr.data as Customer) ?? null,
        settings: sr.data as QuoteSettings,
        photos: Object.fromEntries(((ph.data as { sku: string; image: string }[]) ?? []).map((p) => [p.sku, p.image])),
        typedPriceSkus: ((tp.data as { sku: string }[]) ?? []).map((p) => p.sku),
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
  const hasPhotos = lines.some(photoOf)
  const included = settings.included_text.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => {
    const i = s.indexOf(':')
    return i > 0 ? { h: s.slice(0, i), t: s.slice(i + 1).trim() } : { h: '', t: s }
  })
  const fmtDate = (s: string | null) => (s ? new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '—')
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

      <section className="qs-page">
        <div className="qs-top">
          <img src={logo} alt="Red Solutions" />
          <div>
            <div className="qs-word">QUOTE</div>
            <div className="qs-meta">
              No. <b>{q.id}</b> · {fmtDate(q.date)} · Good through <b>{fmtDate(q.valid_until)}</b>
            </div>
          </div>
        </div>
        <div className="qs-who">
          <div>
            <div className="qs-label">Prepared for</div>
            {customer ? billToLines(customer).map((l, i) => <div key={l} style={i === 0 ? { fontWeight: 700 } : undefined}>{l}</div>) : '—'}
            {(customer?.phone || customer?.email) && <div>{[customer.phone, customer.email].filter(Boolean).join(' · ')}</div>}
          </div>
          {customer && shipToLines(customer).length > 0 && (
            <div>
              <div className="qs-label">Ship to</div>
              {shipToLines(customer).map((l) => <div key={l}>{l}</div>)}
            </div>
          )}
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
        <table className="qs-lines">
          <tbody>
            {sections.map((s) => {
              const ls = lines.filter((l) => (l.section ?? '') === s)
              return (
                <Fragment key={s || '_'}>
                  {named && (
                    <tr className="sec">
                      <td colSpan={hasPhotos ? 3 : 2}>{s || 'Other items'}</td>
                      <td className="num">{money(ls.reduce((a, l) => a + amt(l), 0))}</td>
                    </tr>
                  )}
                  {ls.map((l) => (
                    <tr key={l.id}>
                      {hasPhotos && <td className="ph">{photoOf(l) ? <img src={photoOf(l)} alt="" /> : null}</td>}
                      <td>
                        <b>{l.description}</b>
                        {l.kind === 'part' && l.sku && <span className="pn"> · {l.sku}</span>}
                        {l.details && <div className="d">{l.details}</div>}
                      </td>
                      <td className="q">{l.kind === 'labor' ? `${l.qty} hr × ${money(l.unit_price)}` : l.unit_price === 0 ? l.qty : `${l.qty} × ${money(l.unit_price)}`}</td>
                      <td className="num">{l.unit_price !== 0 ? money(amt(l)) : l.sku && d.typedPriceSkus.includes(l.sku) ? 'Price to be set' : 'Included'}</td>
                    </tr>
                  ))}
                </Fragment>
              )
            })}
          </tbody>
        </table>
        <div className="qs-after">
          <div className="qs-note">{q.notes}</div>
          <div className="qs-sums">
          <div><span>Subtotal</span><span>{money(subtotal)}</span></div>
          <div><span>{exempt ? 'Sales tax (exempt)' : `Sales tax (${(d.taxRate * 100).toFixed(1)}%)`}</span><span>{money(tax)}</span></div>
          <div className="qs-total"><span className="tk">TOTAL</span><span className="tk">{money(total)}</span></div>
          {q.show_financing && (
            <div className="qs-fin"><span>Example: {downPct}% down {money(down)}</span><span>{money(total - down)} financed</span></div>
          )}
        </div>
        </div>

        <div className="qs-end">
          {q.kind === 'sale' && included.length > 0 && (
            <>
              <div className="qs-label">What comes with every setup</div>
              <div className="qs-inc">
                {included.map((x, i) => <div key={i}>{x.h && <b>{x.h}: </b>}{x.t}</div>)}
              </div>
            </>
          )}
          <div className="qs-label">Terms (example)</div>
          <div className="qs-terms">{settings.terms_text}</div>
          <div className="qs-sign">
            <div>Customer signature</div><div>Printed name / title</div><div>Date</div>
          </div>
          <div className="qs-foot">
            <span>{settings.contact_line}</span>
            <span>Quote {q.id}</span>
          </div>
        </div>
      </section>
    </div>
  )
}
