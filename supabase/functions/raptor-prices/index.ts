// Weekly check of our retail prices against Raptor's public store, one part
// number at a time. Raptor OK'd this on Dec 23 2026. It only records what
// Raptor charges (raptor_prices); it never changes a shop price. pg_cron calls
// it with a secret kept in the vault, so nobody else can set it off.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { parseProduct, productPaths } from './parse.ts'

const SITE = 'https://support.raptordynamic.com'
const PAUSE_MS = 3000 // between page loads, to stay easy on their site
const TIME_LIMIT_MS = 240_000

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

class Blocked extends Error {}
class Missing extends Error {}

async function page(path: string): Promise<string> {
  await new Promise((r) => setTimeout(r, PAUSE_MS))
  const res = await fetch(SITE + path, {
    headers: { 'User-Agent': 'weekly-retail-price-check/1.0', Accept: 'text/html' },
    signal: AbortSignal.timeout(20_000),
  })
  if (res.status === 403 || res.status === 429) throw new Blocked(`Raptor's site refused the check (HTTP ${res.status})`)
  if (res.status === 404) throw new Missing()
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return await res.text()
}

interface Result {
  status: 'ok' | 'not_found' | 'no_price' | 'error'
  raptor_name?: string | null
  raptor_price?: number | null
  path?: string | null
  note?: string | null
}

async function lookUp(sku: string, knownPath: string | null): Promise<Result> {
  const tryPage = async (path: string): Promise<Result | null> => {
    try {
      const p = parseProduct(await page(path))
      if (p.ref !== sku) return null
      return { status: p.price ? 'ok' : 'no_price', raptor_name: p.name, raptor_price: p.price, path }
    } catch (e) {
      if (e instanceof Missing) return null
      throw e
    }
  }
  if (knownPath) {
    const hit = await tryPage(knownPath)
    if (hit) return hit
  }
  const paths = productPaths(await page(`/shop?search=${encodeURIComponent(sku)}`)).filter((p) => p !== knownPath)
  for (const path of paths.slice(0, 4)) {
    const hit = await tryPage(path)
    if (hit) return hit
  }
  return { status: 'not_found', note: paths.length ? 'No result had this exact part number' : 'No search results' }
}

async function run(parts: { sku: string; path: string | null }[]) {
  const started = Date.now()
  for (const { sku, path } of parts) {
    if (Date.now() - started > TIME_LIMIT_MS) break
    let r: Result
    try {
      r = await lookUp(sku, path)
    } catch (e) {
      const note = e instanceof Error ? e.message : String(e)
      if (e instanceof Blocked) {
        // Leave them alone until next week's run instead of knocking again.
        await db.from('raptor_check_state').update({
          paused_until: new Date(Date.now() + 5 * 86400_000).toISOString(), note,
        }).eq('id', true)
        return
      }
      r = { status: 'error', note }
    }
    const row: Record<string, unknown> = { sku, status: r.status, note: r.note ?? null, checked_at: new Date().toISOString() }
    // A failed load keeps the last price we saw.
    if (r.status !== 'error') Object.assign(row, { raptor_name: r.raptor_name ?? null, raptor_price: r.raptor_price ?? null, path: r.path ?? null })
    const { error } = await db.from('raptor_prices').upsert(row)
    if (error) console.error(sku, error.message)
  }
}

Deno.serve(async (req) => {
  const { data: allowed } = await db.rpc('raptor_secret_ok', { p_secret: req.headers.get('x-check-secret') ?? '' })
  if (allowed !== true) return new Response('not allowed', { status: 401 })

  const body = await req.json().catch(() => ({}))
  const { data, error } = await db.rpc('raptor_next_parts', {
    p_limit: 15,
    p_skus: Array.isArray(body.skus) ? body.skus : null,
  })
  if (error) return new Response(error.message, { status: 500 })
  // Answer right away; the slow part carries on in the background.
  // deno-lint-ignore no-explicit-any
  ;(globalThis as any).EdgeRuntime.waitUntil(run(data ?? []))
  return Response.json({ checking: (data ?? []).length }, { status: 202 })
})
