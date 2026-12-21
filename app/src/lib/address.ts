type BillTo = {
  name: string
  contact?: string | null
  company?: string | null
  address?: string | null
  city?: string | null
  state?: string | null
  zip?: string | null
}

function streetLines(address?: string | null, city?: string | null, state?: string | null, zip?: string | null): string[] {
  const place = [city?.trim(), [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  return [address?.trim(), place].filter((s): s is string => !!s)
}

/** Person, business and address, one per line, in QuickBooks order. */
export function billToLines(c: BillTo): string[] {
  const names = [c.contact, c.name, c.company].map((s) => s?.trim()).filter((s): s is string => !!s)
  const unique = names.filter((n, i) => names.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i)
  return [...unique, ...streetLines(c.address, c.city, c.state, c.zip)]
}

type ShipTo = { ship_address?: string | null; ship_city?: string | null; ship_state?: string | null; ship_zip?: string | null }

/** Empty when goods ship to the billing address. */
export function shipToLines(c: ShipTo): string[] {
  return c.ship_address?.trim() ? streetLines(c.ship_address, c.ship_city, c.ship_state, c.ship_zip) : []
}
