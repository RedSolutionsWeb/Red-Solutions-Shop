import type { Customer, Dealer, Invoice, InvoiceLine, Order, Profile, Ticket } from './types'
import { SERVICE_PRESETS } from './servicePresets'

function csvCell(v: string | number): string {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export interface QboContext {
  invoice: Invoice
  lines: InvoiceLine[]
  customer?: Customer | null
  ticket?: Ticket | null
  order?: Order | null
  dealer?: Dealer | null
  rep?: Profile | null
  // sku -> the part's real QuickBooks item name (leaf, no category path).
  // When a line's sku resolves here, this is used for Item(Product/Service)
  // instead of the line's free-text description, so the CSV import matches
  // the existing QBO item instead of creating a duplicate.
  qboItemNames?: Record<string, string>
}

export function invoiceMemo(ctx: QboContext): string {
  let memo = ''
  if (ctx.ticket) {
    memo = `${[ctx.ticket.make, ctx.ticket.model].filter(Boolean).join(' ')} S/N ${ctx.ticket.serial ?? ''} — ticket ${ctx.ticket.id}`
    // Customer is still billed up front; the shop turns this in to the
    // manufacturer/insurer afterward and gets a credit memo back. Flag it
    // in the memo so it isn't mistaken for an ordinary tax-exempt sale —
    // a CSV cell can't carry bold, so **asterisks** mark it for whoever
    // bolds it by hand once the invoice is in QuickBooks.
    if (ctx.ticket.warranty === 'warranty') memo = `**Warranty Pending Approval from Manufacturer** — ${memo}`
    else if (ctx.ticket.warranty === 'insurance') memo = `**Turn in to Insurance** — ${memo}`
  } else if (ctx.order) {
    const po = ctx.order.po ? ` — PO ${ctx.order.po}` : ''
    memo = `Dealer order ${ctx.order.id}${po} — ${ctx.order.ship_method ?? ''}`
  } else {
    memo = 'Parts sale'
  }
  if (ctx.rep) memo += (memo ? ' — ' : '') + `sold by ${ctx.rep.name}`
  return memo
}

// Exact QuickBooks Online invoice-import column order.
const QBO_HEADER = [
  '*InvoiceNo',
  '*Customer',
  '*InvoiceDate',
  '*DueDate',
  'Terms',
  'Memo',
  'Item(Product/Service)',
  'ItemDescription',
  'ItemQuantity',
  'ItemRate',
  '*ItemAmount',
  'Taxable',
]

// Typed-in lines have no part behind them; they all go to this QuickBooks item (id 903).
const QBO_MISC_ITEM = 'Miscellaneous Shop Parts'

/** Lines that would reach QuickBooks without a matching product there. */
export function linesWithoutQboItem(lines: InvoiceLine[], qboItemNames: Record<string, string>): InvoiceLine[] {
  return lines.filter((l) => l.kind !== 'labor' && l.kind !== 'other' && !(l.sku && qboItemNames[l.sku]))
}

export function invoiceToQboRows(ctx: QboContext): string[][] {
  const customerName = ctx.customer?.name ?? ctx.dealer?.name ?? ''
  const memo = invoiceMemo(ctx)
  // invoice.tax_exempt is already the authoritative answer for every
  // invoice source (ticket warranty, dealer resale, or a retail sale's
  // own exempt checkbox) — derive from it directly instead of
  // re-guessing from ticket/order presence.
  const taxable = ctx.invoice.tax_exempt ? 'N' : 'Y'

  return ctx.lines.map((line) => {
    const qboName = line.sku ? ctx.qboItemNames?.[line.sku] : undefined
    // "Service Labor" is the shop's real QuickBooks labor item name —
    // a plain "Labor" doesn't match anything in QBO's catalog and would
    // import as a brand-new duplicate item.
    const item =
      line.kind === 'labor'
        ? (SERVICE_PRESETS.find((p) => p.label === line.description)?.label ?? 'Service Labor')
        : line.kind === 'other'
          ? QBO_MISC_ITEM
          : (qboName ?? line.description)
    return [
      ctx.invoice.id,
      customerName,
      ctx.invoice.date,
      ctx.invoice.due_date ?? '',
      ctx.invoice.terms,
      memo,
      item,
      line.description,
      String(line.qty),
      line.unit_price.toFixed(2),
      line.amount.toFixed(2),
      taxable,
    ]
  })
}

export function toCsv(rows: string[][]): string {
  return [QBO_HEADER, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
