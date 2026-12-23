// Reads Raptor's store pages (an Odoo shop). Kept apart from index.ts so it
// can be tested without the network.

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }

function text(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, e) => ENTITIES[e.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim()
}

/** Product pages linked from a search results page, without repeats. */
export function productPaths(html: string): string[] {
  const found = new Set<string>()
  for (const m of html.matchAll(/href="(?:https?:\/\/support\.raptordynamic\.com)?(\/shop\/(?!category\/|cart|checkout|payment)[^"?#]*-\d+)(?:[?#][^"]*)?"/gi)) {
    found.add(m[1])
  }
  return [...found]
}

export interface Product {
  ref: string | null
  name: string | null
  price: number | null
}

function amount(s: string | undefined): number | null {
  if (!s) return null
  const n = Number(text(s).replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

export function parseProduct(html: string): Product {
  const ref = text(html).match(/Internal Reference\s*:?\s*([A-Za-z0-9][A-Za-z0-9._\/-]*)/i)?.[1] ?? null
  const name = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
  const price =
    amount(html.match(/itemprop="price"[^>]*\bcontent="([^"]+)"/i)?.[1]) ??
    amount(html.match(/itemprop="price"[^>]*>([^<]+)</i)?.[1]) ??
    amount(html.match(/class="[^"]*\boe_price\b[^"]*"[^>]*>[\s\S]{0,200}?class="oe_currency_value"[^>]*>([^<]+)</i)?.[1])
  return { ref, name: name ? text(name) || null : null, price }
}
